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

    const { roomId, storyId, seconds } = await req.json();

    if (!roomId || !storyId) {
      throw new Error('Missing required fields');
    }

    // Verify user is the room owner
    const { data: room, error: roomError } = await supabaseClient
      .from('rooms')
      .select('owner_id')
      .eq('id', roomId)
      .single();

    if (roomError || !room) {
      throw new Error('Room not found');
    }

    if (room.owner_id !== user.id) {
      throw new Error('Only the room owner can start voting');
    }

    // Update room status and set active story
    const { error: updateError } = await supabaseClient
      .from('rooms')
      .update({
        status: 'voting',
        active_story_id: storyId,
      })
      .eq('id', roomId);

    if (updateError) {
      console.error('Room update error:', updateError);
      throw new Error('Failed to start voting');
    }

    // Clear any existing votes for this story
    const { error: deleteError } = await supabaseClient
      .from('votes')
      .delete()
      .eq('room_id', roomId)
      .eq('story_id', storyId);

    if (deleteError) {
      console.error('Vote deletion error:', deleteError);
      // Don't throw here, continue even if deletion fails
    }

    console.log('Voting started successfully:', { roomId, storyId, seconds });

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