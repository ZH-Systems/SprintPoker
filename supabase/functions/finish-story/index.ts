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
      throw new Error('Only the room owner can finish stories');
    }

    if (room.status !== 'revealed') {
      throw new Error('Room must be in revealed state to finish story');
    }

    if (!room.active_story_id) {
      throw new Error('No active story to finish');
    }

    // Mark story as done
    const { error: storyUpdateError } = await supabaseClient
      .from('stories')
      .update({ status: 'done' })
      .eq('id', room.active_story_id);

    if (storyUpdateError) {
      console.error('Story update error:', storyUpdateError);
      throw new Error('Failed to finish story');
    }

    // Reset room to waiting state
    const { error: roomUpdateError } = await supabaseClient
      .from('rooms')
      .update({
        status: 'waiting',
        active_story_id: null,
      })
      .eq('id', roomId);

    if (roomUpdateError) {
      console.error('Room update error:', roomUpdateError);
      throw new Error('Failed to reset room state');
    }

    console.log('Story finished successfully:', { roomId, storyId: room.active_story_id });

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