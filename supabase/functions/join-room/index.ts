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

    const { code, name } = await req.json();

    if (!code || !name) {
      throw new Error('Missing required fields');
    }

    // Find valid invite
    const { data: invite, error: inviteError } = await supabaseClient
      .from('invites')
      .select('room_id, expires_at')
      .eq('code', code.toUpperCase())
      .single();

    if (inviteError || !invite) {
      throw new Error('Invalid room code');
    }

    // Check if invite is still valid
    const now = new Date();
    const expiresAt = new Date(invite.expires_at);
    if (now > expiresAt) {
      throw new Error('Room code has expired');
    }

    // Check if user is already a member
    const { data: existingMember } = await supabaseClient
      .from('room_members')
      .select('id')
      .eq('room_id', invite.room_id)
      .eq('user_id', user.id)
      .single();

    if (existingMember) {
      // User is already a member, just update their status
      const { error: updateError } = await supabaseClient
        .from('room_members')
        .update({
          name,
          online: true,
          last_seen: new Date().toISOString(),
        })
        .eq('id', existingMember.id);

      if (updateError) {
        console.error('Member update error:', updateError);
        throw new Error('Failed to update member status');
      }
    } else {
      // Add user as new room member
      const { error: memberError } = await supabaseClient
        .from('room_members')
        .insert({
          room_id: invite.room_id,
          user_id: user.id,
          name,
          is_host: false,
          online: true,
        });

      if (memberError) {
        console.error('Member creation error:', memberError);
        throw new Error('Failed to join room');
      }
    }

    console.log('User joined room successfully:', { roomId: invite.room_id, userId: user.id });

    return new Response(
      JSON.stringify({ roomId: invite.room_id }),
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