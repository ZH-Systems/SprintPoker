import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useRoomOperations } from '@/hooks/useRoomOperations';

const Join = () => {
  const { code } = useParams<{ code: string }>();
  const [playerName, setPlayerName] = useState('');
  const navigate = useNavigate();
  const { loading, joinRoom } = useRoomOperations();

  useEffect(() => {
    if (!code) {
      navigate('/');
    }
  }, [code, navigate]);

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code || !playerName) return;
    
    try {
      const result = await joinRoom(code, playerName);
      navigate(`/room/${result.roomId}`);
    } catch (error) {
      // Error is handled in the hook
    }
  };

  const handleBackToHome = () => {
    navigate('/');
  };

  if (!code) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle>Join Planning Session</CardTitle>
          <CardDescription>
            Room Code: <span className="font-mono font-bold">{code}</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleJoinRoom} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="playerName">Your Name</Label>
              <Input
                id="playerName"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Enter your name"
                required
                autoFocus
              />
            </div>
            
            <div className="space-y-2">
              <Button 
                type="submit" 
                className="w-full" 
                disabled={loading || !playerName}
              >
                {loading ? 'Joining...' : 'Join Room'}
              </Button>
              
              <Button 
                type="button" 
                variant="outline" 
                className="w-full"
                onClick={handleBackToHome}
              >
                Back to Home
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default Join;