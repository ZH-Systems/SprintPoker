import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const DECK_PRESETS = {
  fibonacci: ['0', '½', '1', '2', '3', '5', '8', '13', '20', '40', '100', '?', '☕'],
  tshirt: ['XS', 'S', 'M', 'L', 'XL', '?', '☕'],
  powers_of_2: ['1', '2', '4', '8', '16', '32', '64', '?', '☕'],
};

function generateRoomCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < 8; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Get the JWT token from the Authorization header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('Missing Authorization header');
    }

    // Use anon key for JWT verification
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: authHeader },
        },
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );

    // Get the authenticated user from the JWT token
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser();
    if (authError || !user) {
      console.error('Auth error:', authError);
      throw new Error('Unauthorized');
    }

    const { name, deckPreset } = await req.json();

    if (!name || !deckPreset || !DECK_PRESETS[deckPreset as keyof typeof DECK_PRESETS]) {
      throw new Error('Invalid request data');
    }

    const deck = DECK_PRESETS[deckPreset as keyof typeof DECK_PRESETS];

    // Create room
    const { data: room, error: roomError } = await supabaseClient
      .from('rooms')
      .insert({
        name,
        deck,
        status: 'waiting',
        owner_id: user.id,
      })
      .select()
      .single();

    if (roomError) {
      console.error('Room creation error:', roomError);
      throw new Error('Failed to create room');
    }

    // Generate unique invite code
    let code = generateRoomCode();
    let codeUnique = false;
    let attempts = 0;

    while (!codeUnique && attempts < 10) {
      const { data: existingInvite } = await supabaseClient
        .from('invites')
        .select('id')
        .eq('code', code)
        .single();

      if (!existingInvite) {
        codeUnique = true;
      } else {
        code = generateRoomCode();
        attempts++;
      }
    }

    if (!codeUnique) {
      throw new Error('Failed to generate unique room code');
    }

    // Create invite
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30); // Expires in 30 days

    const { error: inviteError } = await supabaseClient
      .from('invites')
      .insert({
        room_id: room.id,
        code,
        expires_at: expiresAt.toISOString(),
      });

    if (inviteError) {
      console.error('Invite creation error:', inviteError);
      throw new Error('Failed to create invite');
    }

    // Add user as room member (host)
    const { error: memberError } = await supabaseClient
      .from('room_members')
      .insert({
        room_id: room.id,
        user_id: user.id,
        name: user.email?.split('@')[0] || 'Host',
        is_host: true,
        online: true,
      });

    if (memberError) {
      console.error('Member creation error:', memberError);
      throw new Error('Failed to add user to room');
    }

    console.log('Room created successfully:', { roomId: room.id, code });

    return new Response(
      JSON.stringify({ roomId: room.id, invite: code }),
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