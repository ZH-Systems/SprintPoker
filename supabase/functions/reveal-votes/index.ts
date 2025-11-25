import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function calculateAverage(votes: Array<{ value: string }>): number | null {
  const numericVotes = votes
    .map(vote => {
      const value = vote.value;
      if (value === '½') return 0.5;
      const num = parseFloat(value);
      return isNaN(num) ? null : num;
    })
    .filter(val => val !== null) as number[];

  if (numericVotes.length === 0) {
    return null;
  }

  const sum = numericVotes.reduce((acc, val) => acc + val, 0);
  return Math.round((sum / numericVotes.length) * 10) / 10; // Round to 1 decimal place
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    );

    // Get the authenticated user
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser();
    if (authError || !user) {
      throw new Error('Unauthorized');
    }

    const { roomId } = await req.json();

    if (!roomId) {
      throw new Error('Missing room ID');
    }

    // Verify user is the room owner
    const { data: room, error: roomError } = await supabaseClient
      .from('rooms')
      .select('owner_id, active_story_id, status')
      .eq('id', roomId)
      .single();

    if (roomError || !room) {
      throw new Error('Room not found');
    }

    if (room.owner_id !== user.id) {
      throw new Error('Only the room owner can reveal votes');
    }

    if (room.status !== 'voting') {
      throw new Error('Room is not in voting mode');
    }

    if (!room.active_story_id) {
      throw new Error('No active story to reveal votes for');
    }

    // Get all votes for the active story
    const { data: votes, error: votesError } = await supabaseClient
      .from('votes')
      .select('value')
      .eq('room_id', roomId)
      .eq('story_id', room.active_story_id);

    if (votesError) {
      console.error('Votes fetch error:', votesError);
      throw new Error('Failed to fetch votes');
    }

    // Calculate average
    const average = calculateAverage(votes || []);

    // Update story with average
    const { error: storyUpdateError } = await supabaseClient
      .from('stories')
      .update({ avg: average })
      .eq('id', room.active_story_id);

    if (storyUpdateError) {
      console.error('Story update error:', storyUpdateError);
      throw new Error('Failed to update story average');
    }

    // Update room status to revealed
    const { error: roomUpdateError } = await supabaseClient
      .from('rooms')
      .update({ status: 'revealed' })
      .eq('id', roomId);

    if (roomUpdateError) {
      console.error('Room update error:', roomUpdateError);
      throw new Error('Failed to reveal votes');
    }

    console.log('Votes revealed successfully:', { roomId, storyId: room.active_story_id, average });

    return new Response(
      JSON.stringify({ success: true, average }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error) {
    console.error('Function error:', error);
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : 'Unknown error' 
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      }
    );
  }
});