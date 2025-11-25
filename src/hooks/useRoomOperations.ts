import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';

export const DECK_PRESETS = {
  fibonacci: ['0', '½', '1', '2', '3', '5', '8', '13', '20', '40', '100', '?', '☕'],
  tshirt: ['XS', 'S', 'M', 'L', 'XL', '?', '☕'],
  powers_of_2: ['1', '2', '4', '8', '16', '32', '64', '?', '☕'],
};

export const useRoomOperations = () => {
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const { user } = useAuth();

  const createRoom = async (name: string, deckPreset: keyof typeof DECK_PRESETS) => {
    setLoading(true);
    try {
      // Ensure there's a session (anonymous if needed)
      let currentUser = user;
      if (!currentUser) {
        const { data: sessionRes } = await supabase.auth.getSession();
        if (!sessionRes.session) {
          const { data: anon, error: anonErr } = await supabase.auth.signInAnonymously();
          if (anonErr || !anon.user) {
            throw new Error('Anonymous sign-in is disabled. Enable it in Supabase Auth settings.');
          }
          currentUser = anon.user;
        } else {
          currentUser = sessionRes.session.user;
        }
      }

      const { data, error } = await supabase.functions.invoke('create-room', {
        body: { name, deckPreset }
      });

      if (error) throw error;

      toast({
        title: "Room created!",
        description: `Room "${name}" has been created successfully.`,
      });

      return data;
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to create room",
        variant: "destructive",
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const joinRoom = async (code: string, name: string) => {
    setLoading(true);
    try {
      // Ensure there's a session (anonymous if needed)
      let currentUser = user;
      if (!currentUser) {
        const { data: sessionRes } = await supabase.auth.getSession();
        if (!sessionRes.session) {
          const { data: anon, error: anonErr } = await supabase.auth.signInAnonymously();
          if (anonErr || !anon.user) {
            throw new Error('Anonymous sign-in is disabled. Enable it in Supabase Auth settings.');
          }
          currentUser = anon.user;
        } else {
          currentUser = sessionRes.session.user;
        }
      }

      const { data, error } = await supabase.functions.invoke('join-room', {
        body: { code, name }
      });

      if (error) throw error;

      toast({
        title: "Joined room!",
        description: `Welcome to the room, ${name}!`,
      });

      return data;
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to join room",
        variant: "destructive",
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const startVoting = async (roomId: string, storyId: string, seconds: number = 90) => {
    try {
      const { error } = await supabase.functions.invoke('start-voting', {
        body: { roomId, storyId, seconds }
      });

      if (error) throw error;
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to start voting",
        variant: "destructive",
      });
      throw error;
    }
  };

  const castVote = async (roomId: string, storyId: string, value: string) => {
    try {
      const { error } = await supabase.functions.invoke('cast-vote', {
        body: { roomId, storyId, value }
      });

      if (error) throw error;
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to cast vote",
        variant: "destructive",
      });
      throw error;
    }
  };

  const revealVotes = async (roomId: string) => {
    try {
      const { error } = await supabase.functions.invoke('reveal-votes', {
        body: { roomId }
      });

      if (error) throw error;
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to reveal votes",
        variant: "destructive",
      });
      throw error;
    }
  };

  const finishStory = async (roomId: string) => {
    try {
      const { error } = await supabase.functions.invoke('finish-story', {
        body: { roomId }
      });

      if (error) throw error;
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to finish story",
        variant: "destructive",
      });
      throw error;
    }
  };

  return {
    loading,
    createRoom,
    joinRoom,
    startVoting,
    castVote,
    revealVotes,
    finishStory,
  };
};