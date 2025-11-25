import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/contexts/AuthContext';
import { useRoomOperations, DECK_PRESETS } from '@/hooks/useRoomOperations';
import { supabase } from '@/integrations/supabase/client';

const Home = () => {
  const [roomName, setRoomName] = useState('My Planning Session');
  const [deckPreset, setDeckPreset] = useState<keyof typeof DECK_PRESETS>('fibonacci');
  const [joinCode, setJoinCode] = useState('');
  const [playerName, setPlayerName] = useState('');
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { loading, createRoom, joinRoom } = useRoomOperations();

  // Check for last room on mount and redirect if user is still a member
  useEffect(() => {
    if (!user) return;

    const checkLastRoom = async () => {
      const lastRoomId = localStorage.getItem('lastRoomId');
      if (!lastRoomId) return;

      try {
        // Check if user is still a member of the room
        const { data: membership } = await supabase
          .from('room_members')
          .select('room_id')
          .eq('room_id', lastRoomId)
          .eq('user_id', user.id)
          .maybeSingle();

        if (membership) {
          navigate(`/room/${lastRoomId}`, { replace: true });
        } else {
          // Clear invalid room ID
          localStorage.removeItem('lastRoomId');
        }
      } catch (error) {
        console.error('Error checking last room:', error);
        localStorage.removeItem('lastRoomId');
      }
    };

    checkLastRoom();
  }, [user, navigate]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const result = await createRoom(roomName, deckPreset);
      navigate(`/room/${result.roomId}`);
    } catch (error) {
      // Error is handled in the hook
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode || !playerName) return;
    
    try {
      const result = await joinRoom(joinCode, playerName);
      navigate(`/room/${result.roomId}`);
    } catch (error) {
      // Error is handled in the hook
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-foreground">Sprint Poker</h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">
              Welcome, {user?.email}
            </span>
            <Button variant="outline" onClick={signOut}>
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold mb-2">Planning Poker Sessions</h2>
            <p className="text-muted-foreground">
              Create a new room or join an existing one to start estimating user stories
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-8">
            {/* Create Room */}
            <Card>
              <CardHeader>
                <CardTitle>Create New Room</CardTitle>
                <CardDescription>
                  Start a new planning poker session
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateRoom} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="roomName">Room Name</Label>
                    <Input
                      id="roomName"
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="Enter room name"
                      required
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="deckPreset">Card Deck</Label>
                    <Select value={deckPreset} onValueChange={(value: keyof typeof DECK_PRESETS) => setDeckPreset(value)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a deck" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="fibonacci">Fibonacci (0, ½, 1, 2, 3, 5, 8, 13...)</SelectItem>
                        <SelectItem value="tshirt">T-Shirt (XS, S, M, L, XL)</SelectItem>
                        <SelectItem value="powers_of_2">Powers of 2 (1, 2, 4, 8, 16...)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Button type="submit" className="w-full" disabled={loading}>
                    {loading ? 'Creating...' : 'Create Room'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Join Room */}
            <Card>
              <CardHeader>
                <CardTitle>Join Existing Room</CardTitle>
                <CardDescription>
                  Enter the room code to join a session
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleJoinRoom} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="joinCode">Room Code</Label>
                    <Input
                      id="joinCode"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="Enter room code"
                      required
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="playerName">Your Name</Label>
                    <Input
                      id="playerName"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Enter your name"
                      required
                    />
                  </div>

                  <Button 
                    type="submit" 
                    className="w-full" 
                    disabled={loading || !joinCode || !playerName}
                  >
                    {loading ? 'Joining...' : 'Join Room'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          <Separator className="my-8" />

          <div className="text-center">
            <h3 className="text-lg font-semibold mb-2">How it works</h3>
            <div className="grid md:grid-cols-3 gap-4 text-sm text-muted-foreground">
              <div>
                <div className="font-medium mb-1">1. Create or Join</div>
                <div>Start a new room or join with a code</div>
              </div>
              <div>
                <div className="font-medium mb-1">2. Add Stories</div>
                <div>Add user stories to estimate</div>
              </div>
              <div>
                <div className="font-medium mb-1">3. Vote & Reveal</div>
                <div>Vote on story points and reveal results</div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Home;