import React, { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Check, Crown, Dot, Hourglass, UserX, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';

interface Player {
  id: string;
  user_id: string;
  name: string;
  is_host: boolean;
  online: boolean;
}

interface PlayerListProps {
  players: Player[];
  votes: Array<{ user_id: string; value: string }>;
  currentUserId?: string;
  roomStatus: 'waiting' | 'voting' | 'revealed';
  roomId: string;
  isHost: boolean;
  onKick?: (userId: string) => void;
  onNameUpdate?: () => void;
}

export const PlayerList = ({ players, votes, currentUserId, roomStatus, roomId, isHost, onKick, onNameUpdate }: PlayerListProps) => {
  const hasVoted = (userId: string) => votes.some(vote => vote.user_id === userId);
  const isVotingActive = roomStatus === 'voting';
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [updating, setUpdating] = useState(false);

  const handleEditClick = (player: Player) => {
    setEditingUserId(player.id);
    setNewName(player.name);
  };

  const handleSaveName = async (memberId: string) => {
    if (!newName.trim() || updating) return;
    
    setUpdating(true);
    try {
      const { error } = await supabase
        .from('room_members')
        .update({ name: newName.trim() })
        .eq('id', memberId);

      if (error) throw error;
      
      setEditingUserId(null);
      onNameUpdate?.();
    } catch (error) {
      console.error('Error updating name:', error);
    } finally {
      setUpdating(false);
    }
  };

  const handleKick = async (userId: string) => {
    if (!isHost || updating) return;
    
    setUpdating(true);
    try {
      const { error } = await supabase
        .from('room_members')
        .delete()
        .eq('room_id', roomId)
        .eq('user_id', userId);

      if (error) throw error;
      
      onKick?.(userId);
    } catch (error) {
      console.error('Error kicking user:', error);
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-2">
      {players.map((player) => (
        <div
          key={player.id}
          className={cn(
            "flex items-center justify-between p-3 rounded-lg border",
            "transition-colors duration-200",
            player.online ? "bg-card" : "bg-muted/50"
          )}
        >
          <div className="flex items-center gap-2 flex-1">
            <div className="flex items-center gap-1">
              <Dot
                className={cn(
                  "h-4 w-4",
                  player.online ? "text-green-500" : "text-muted-foreground"
                )}
              />
              {player.is_host && (
                <Crown className="h-4 w-4 text-yellow-500" />
              )}
            </div>
            
            {editingUserId === player.id ? (
              <div className="flex items-center gap-2 flex-1">
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="h-8 text-sm"
                  maxLength={50}
                  disabled={updating}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName(player.id);
                    if (e.key === 'Escape') setEditingUserId(null);
                  }}
                  autoFocus
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleSaveName(player.id)}
                  disabled={updating || !newName.trim()}
                >
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditingUserId(null)}
                  disabled={updating}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-1">
                <span className={cn(
                  "font-medium",
                  player.user_id === currentUserId && "text-primary",
                  !player.online && "text-muted-foreground"
                )}>
                  {player.name}
                  {player.user_id === currentUserId && " (You)"}
                </span>
                {player.user_id === currentUserId && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 w-6 p-0"
                    onClick={() => handleEditClick(player)}
                  >
                    <Pencil className="h-3 w-3" />
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isVotingActive && !hasVoted(player.user_id) && player.online && (
              <Badge variant="secondary" className="flex items-center gap-1">
                <Hourglass className="h-3 w-3 animate-hourglass" />
                Voting...
              </Badge>
            )}
            
            {hasVoted(player.user_id) && (
              <Badge variant="default" className="flex items-center gap-1 bg-primary">
                <Check className="h-3 w-3" />
                Submitted
              </Badge>
            )}
            
            {player.is_host && (
              <Badge variant="outline">Host</Badge>
            )}
            
            {!player.online && (
              <Badge variant="secondary">Offline</Badge>
            )}

            {isHost && player.user_id !== currentUserId && !player.is_host && (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                onClick={() => handleKick(player.user_id)}
                disabled={updating}
                title="Kick player"
              >
                <UserX className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};