import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRoomOperations } from '@/hooks/useRoomOperations';
import { VotingCard } from '@/components/room/VotingCard';
import { PlayerList } from '@/components/room/PlayerList';
import { Timer } from '@/components/room/Timer';
import { useToast } from '@/components/ui/use-toast';
import { Copy, Plus, Eye, SkipForward } from 'lucide-react';

const Room = () => {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const { startVoting, castVote, revealVotes, finishStory } = useRoomOperations();

  const [room, setRoom] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>([]);
  const [votes, setVotes] = useState<any[]>([]);
  const [invite, setInvite] = useState<any>(null);
  const [newStoryTitle, setNewStoryTitle] = useState('');
  const [loading, setLoading] = useState(true);

  // Store current room in localStorage
  useEffect(() => {
    if (roomId) {
      localStorage.setItem('lastRoomId', roomId);
    }
  }, [roomId]);

  // Initial data fetch with retry for race conditions
  useEffect(() => {
    if (!roomId || !user) return;

    const fetchRoomData = async (attempt = 0) => {
      try {
        const [roomRes, membersRes, storiesRes, inviteRes] = await Promise.all([
          supabase.from('rooms').select('*').eq('id', roomId).single(),
          supabase.from('room_members').select('*').eq('room_id', roomId),
          supabase.from('stories').select('*').eq('room_id', roomId).order('created_at', { ascending: true }),
          supabase.from('invites').select('*').eq('room_id', roomId).maybeSingle()
        ]);

        if (roomRes.error) throw roomRes.error;
        
        // Check if current user is a member
        const isMember = membersRes.data?.some(m => m.user_id === user.id);
        
        // If room exists but user is not a member yet, retry (race condition handling)
        if (!isMember && attempt < 3) {
          setTimeout(() => fetchRoomData(attempt + 1), 500);
          return;
        }
        
        setRoom(roomRes.data);
        setMembers(membersRes.data || []);
        setStories(storiesRes.data || []);
        setInvite(inviteRes.data);

        // Fetch votes if there's an active story
        if (roomRes.data.active_story_id) {
          const { data: votesData } = await supabase
            .from('votes')
            .select('*')
            .eq('story_id', roomRes.data.active_story_id);
          setVotes(votesData || []);
        }

        setLoading(false);
      } catch (error) {
        console.error('Error fetching room data:', error);
        toast({
          title: "Error",
          description: "Failed to load room data",
          variant: "destructive",
        });
        navigate('/');
      }
    };

    fetchRoomData();
  }, [roomId, user, navigate, toast]);

  // Real-time subscriptions - optimized for instant updates
  useEffect(() => {
    if (!roomId) return;

    const roomChannel = supabase
      .channel(`room:${roomId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        (payload) => {
          setRoom(payload.new as any);
          // If active story changed, fetch votes for new story
          if (payload.new.active_story_id !== (payload.old as any).active_story_id) {
            if (payload.new.active_story_id) {
              supabase
                .from('votes')
                .select('*')
                .eq('story_id', payload.new.active_story_id)
                .then(({ data }) => setVotes(data || []));
            } else {
              setVotes([]);
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_members', filter: `room_id=eq.${roomId}` },
        (payload) => setMembers(prev => [...prev, payload.new as any])
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'room_members', filter: `room_id=eq.${roomId}` },
        (payload) => setMembers(prev => prev.map(m => m.id === payload.new.id ? payload.new as any : m))
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'room_members', filter: `room_id=eq.${roomId}` },
        (payload) => setMembers(prev => prev.filter(m => m.id !== payload.old.id))
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'stories', filter: `room_id=eq.${roomId}` },
        (payload) => setStories(prev => [...prev, payload.new as any])
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'stories', filter: `room_id=eq.${roomId}` },
        (payload) => setStories(prev => prev.map(s => s.id === payload.new.id ? payload.new as any : s))
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'votes', filter: `room_id=eq.${roomId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setVotes(prev => [...prev, payload.new as any]);
          } else if (payload.eventType === 'UPDATE') {
            setVotes(prev => prev.map(v => v.id === payload.new.id ? payload.new as any : v));
          } else if (payload.eventType === 'DELETE') {
            setVotes(prev => prev.filter(v => v.id !== payload.old.id));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(roomChannel);
    };
  }, [roomId]);

  const currentMember = members.find(m => m.user_id === user?.id);
  const isHost = currentMember?.is_host;
  const activeStory = stories.find(s => s.id === room?.active_story_id);
  const userVote = votes.find(v => v.user_id === user?.id);

  const handleAddStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStoryTitle.trim()) return;

    try {
      const { error } = await supabase
        .from('stories')
        .insert({
          room_id: roomId,
          title: newStoryTitle.trim(),
          status: 'active'
        });

      if (error) throw error;
      setNewStoryTitle('');
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to add story",
        variant: "destructive",
      });
    }
  };

  const handleStartVoting = async (storyId: string) => {
    // Optimistic update for instant feedback
    const optimisticRoom = {
      ...room,
      status: 'voting' as const,
      active_story_id: storyId
    };
    setRoom(optimisticRoom);
    setVotes([]); // Clear votes optimistically
    
    try {
      await startVoting(roomId!, storyId, 90);
    } catch (error) {
      // Revert on error
      setRoom(room);
    }
  };

  const handleCastVote = async (value: string) => {
    if (!activeStory || !user) return;
    
    // Optimistic update for instant feedback
    const optimisticVote = {
      id: `temp-${Date.now()}`,
      room_id: roomId!,
      story_id: activeStory.id,
      user_id: user.id,
      value,
      created_at: new Date().toISOString()
    };
    
    setVotes(prev => {
      const existingVoteIndex = prev.findIndex(v => v.user_id === user.id);
      if (existingVoteIndex >= 0) {
        return prev.map((v, i) => i === existingVoteIndex ? optimisticVote : v);
      }
      return [...prev, optimisticVote];
    });

    try {
      await castVote(roomId!, activeStory.id, value);
    } catch (error) {
      // Revert on error
      setVotes(prev => prev.filter(v => v.id !== optimisticVote.id));
    }
  };

  const handleRevealVotes = async () => {
    if (!activeStory) return;
    
    // Optimistic update for instant feedback
    const optimisticRoom = {
      ...room,
      status: 'revealed' as const
    };
    setRoom(optimisticRoom);
    
    try {
      await revealVotes(roomId!);
    } catch (error) {
      // Revert on error
      setRoom(room);
    }
  };

  const handleFinishStory = async () => {
    // Optimistic update for instant feedback
    const optimisticRoom = {
      ...room,
      status: 'waiting' as const,
      active_story_id: null
    };
    setRoom(optimisticRoom);
    setVotes([]); // Clear votes optimistically
    
    try {
      await finishStory(roomId!);
    } catch (error) {
      // Revert on error
      setRoom(room);
    }
  };

  const copyInviteLink = () => {
    if (invite) {
      const inviteUrl = `${window.location.origin}/join/${invite.code}`;
      navigator.clipboard.writeText(inviteUrl);
      toast({
        title: "Invite link copied!",
        description: "Share this link with your team members.",
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!room || !currentMember) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Card>
          <CardContent className="p-6">
            <p>Room not found or access denied.</p>
            <Button onClick={() => {
              localStorage.removeItem('lastRoomId');
              navigate('/');
            }} className="mt-4">
              Back to Home
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <h1 className="text-xl font-bold">{room.name}</h1>
              <Badge variant={
                room.status === 'waiting' ? 'secondary' :
                room.status === 'voting' ? 'default' : 'outline'
              }>
                {room.status}
              </Badge>
            </div>
            
            <div className="flex items-center gap-2">
              {invite && (
                <Button variant="outline" size="sm" onClick={copyInviteLink}>
                  <Copy className="h-4 w-4 mr-2" />
                  Invite Code: {invite.code}
                </Button>
              )}
              <Button variant="outline" onClick={() => {
                localStorage.removeItem('lastRoomId');
                navigate('/');
              }}>
                Leave Room
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6">
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Left Column - Stories */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>User Stories</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  {stories.map((story) => (
                    <div
                      key={story.id}
                      className={`p-3 rounded-lg border transition-all duration-300 ${
                        story.id === room.active_story_id
                          ? 'bg-primary/10 border-primary'
                          : 'bg-card hover:bg-accent hover-scale'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <h4 className="font-medium">{story.title}</h4>
                          {story.avg && (
                            <p className="text-sm text-muted-foreground">
                              Average: {story.avg}
                            </p>
                          )}
                        </div>
                        {isHost && story.status === 'active' && room.status === 'waiting' && (
                          <Button
                            size="sm"
                            onClick={() => handleStartVoting(story.id)}
                            className="hover-scale transition-all"
                          >
                            Start Voting
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddStory} className="flex gap-2">
                  <Input
                    value={newStoryTitle}
                    onChange={(e) => setNewStoryTitle(e.target.value)}
                    placeholder="Add new story..."
                    className="flex-1"
                  />
                  <Button type="submit" size="sm">
                    <Plus className="h-4 w-4" />
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Players ({members.length})</CardTitle>
              </CardHeader>
              <CardContent>
                <PlayerList 
                  players={members} 
                  votes={votes} 
                  currentUserId={user?.id}
                  roomStatus={room.status}
                  roomId={roomId!}
                  isHost={isHost}
                  onKick={(userId) => {
                    toast({
                      title: "Player kicked",
                      description: "The player has been removed from the room.",
                    });
                  }}
                  onNameUpdate={() => {
                    toast({
                      title: "Name updated",
                      description: "Your name has been changed.",
                    });
                  }}
                />
              </CardContent>
            </Card>
          </div>

          {/* Center Column - Voting Cards */}
          <div className="space-y-6">
            {activeStory && (
              <Card className="animate-fade-in">
                <CardHeader>
                  <CardTitle>Current Story</CardTitle>
                </CardHeader>
                <CardContent>
                  <h3 className="font-medium mb-4">{activeStory.title}</h3>
                  
                  {room.status === 'voting' && (
                    <div className="grid grid-cols-3 gap-3 mb-4 animate-scale-in">
                      {room.deck.map((value: string, index: number) => (
                        <div
                          key={value}
                          className="animate-fade-in"
                          style={{ animationDelay: `${index * 0.03}s` }}
                        >
                          <VotingCard
                            value={value}
                            selected={userVote?.value === value}
                            disabled={room.status !== 'voting'}
                            onClick={() => handleCastVote(value)}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {room.status === 'revealed' && (
                    <div className="space-y-4 animate-fade-in">
                      <div className="text-center">
                        <div className="text-2xl font-bold animate-scale-in">
                          Average: {activeStory.avg || 'No votes'}
                        </div>
                      </div>
                      
                      <div className="space-y-2">
                        <h4 className="font-medium">Individual Votes:</h4>
                        {votes.map((vote, index) => {
                          const member = members.find(m => m.user_id === vote.user_id);
                          return (
                            <div 
                              key={vote.id} 
                              className="flex justify-between animate-fade-in"
                              style={{ animationDelay: `${index * 0.05}s` }}
                            >
                              <span>{member?.name}</span>
                              <span className="font-mono font-bold">{vote.value}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {isHost && (
              <Card className="animate-fade-in">
                <CardHeader>
                  <CardTitle>Host Controls</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {room.status === 'voting' && (
                    <Button 
                      onClick={handleRevealVotes} 
                      className="w-full hover-scale transition-all"
                    >
                      <Eye className="h-4 w-4 mr-2" />
                      Reveal Votes
                    </Button>
                  )}
                  
                  {room.status === 'revealed' && activeStory && (
                    <Button 
                      onClick={handleFinishStory} 
                      className="w-full hover-scale transition-all"
                    >
                      <SkipForward className="h-4 w-4 mr-2" />
                      Finish Story
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right Column - Timer & Results */}
          <div className="space-y-6">
            <Timer
              duration={90}
              isActive={room.status === 'voting'}
              onComplete={() => {
                if (isHost) {
                  handleRevealVotes();
                }
              }}
            />

            {room.status === 'revealed' && activeStory && (
              <Card className="animate-fade-in">
                <CardHeader>
                  <CardTitle>Results</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-center mb-4">
                    <div className="text-3xl font-bold text-primary animate-scale-in">
                      {activeStory.avg || '—'}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Story Points
                    </div>
                  </div>

                  <Separator className="my-4" />

                  <div className="space-y-2">
                    <h4 className="font-medium text-sm">Vote Distribution:</h4>
                    {room.deck.map((value: string, index: number) => {
                      const count = votes.filter(v => v.value === value).length;
                      if (count === 0) return null;
                      
                      return (
                        <div 
                          key={value} 
                          className="flex justify-between text-sm animate-fade-in"
                          style={{ animationDelay: `${index * 0.05}s` }}
                        >
                          <span>{value}</span>
                          <span>{count} vote{count !== 1 ? 's' : ''}</span>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};

export default Room;