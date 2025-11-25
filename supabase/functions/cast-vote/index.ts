import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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

    const { roomId, storyId, value } = await req.json();

    if (!roomId || !storyId || !value) {
      throw new Error('Missing required fields');
    }

    // Verify room is in voting status
    const { data: room, error: roomError } = await supabaseClient
      .from('rooms')
      .select('status, active_story_id')
      .eq('id', roomId)
      .single();

    if (roomError || !room) {
      throw new Error('Room not found');
    }

    if (room.status !== 'voting') {
      throw new Error('Room is not in voting mode');
    }

    if (room.active_story_id !== storyId) {
      throw new Error('Story is not currently active');
    }

    // Verify user is a member of the room
    const { data: member, error: memberError } = await supabaseClient
      .from('room_members')
      .select('id')
      .eq('room_id', roomId)
      .eq('user_id', user.id)
      .single();

    if (memberError || !member) {
      throw new Error('User is not a member of this room');
    }

    // Upsert vote (insert or update if exists)
    const { error: voteError } = await supabaseClient
      .from('votes')
      .upsert({
        room_id: roomId,
        story_id: storyId,
        user_id: user.id,
        value,
      }, {
        onConflict: 'room_id,story_id,user_id'
      });

    if (voteError) {
      console.error('Vote upsert error:', voteError);
      throw new Error('Failed to cast vote');
    }

    console.log('Vote cast successfully:', { roomId, storyId, userId: user.id, value });

    return new Response(
      JSON.stringify({ success: true }),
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