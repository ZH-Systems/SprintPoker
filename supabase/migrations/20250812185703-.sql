-- Create enums
CREATE TYPE room_status AS ENUM ('waiting', 'voting', 'revealed');
CREATE TYPE story_status AS ENUM ('active', 'done');

-- Create rooms table
CREATE TABLE public.rooms (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  deck TEXT[] NOT NULL,
  status room_status NOT NULL DEFAULT 'waiting',
  active_story_id UUID,
  owner_id UUID NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create room_members table
CREATE TABLE public.room_members (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  name TEXT NOT NULL,
  is_host BOOLEAN NOT NULL DEFAULT false,
  online BOOLEAN NOT NULL DEFAULT true,
  last_seen TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(room_id, user_id)
);

-- Create stories table
CREATE TABLE public.stories (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  notes TEXT DEFAULT '',
  status story_status NOT NULL DEFAULT 'active',
  avg DECIMAL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create votes table
CREATE TABLE public.votes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  story_id UUID NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  value TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(room_id, story_id, user_id)
);

-- Create invites table
CREATE TABLE public.invites (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Add foreign key constraint for active_story_id
ALTER TABLE public.rooms 
ADD CONSTRAINT fk_rooms_active_story 
FOREIGN KEY (active_story_id) REFERENCES public.stories(id) ON DELETE SET NULL;

-- Create indexes
CREATE INDEX idx_rooms_owner_id ON public.rooms(owner_id);
CREATE INDEX idx_rooms_created_at ON public.rooms(created_at);
CREATE INDEX idx_room_members_room_id ON public.room_members(room_id);
CREATE INDEX idx_room_members_user_id ON public.room_members(user_id);
CREATE INDEX idx_stories_room_id ON public.stories(room_id);
CREATE INDEX idx_stories_status ON public.stories(status);
CREATE INDEX idx_votes_room_id ON public.votes(room_id);
CREATE INDEX idx_votes_story_id ON public.votes(story_id);
CREATE INDEX idx_votes_user_id ON public.votes(user_id);
CREATE INDEX idx_invites_code ON public.invites(code);

-- Enable Row Level Security
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;

-- Helper function to check if user is member of room
CREATE OR REPLACE FUNCTION public.is_room_member(room_id UUID, user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.room_members 
    WHERE room_members.room_id = $1 AND room_members.user_id = $2
  );
$$;

-- Helper function to check if user is room owner
CREATE OR REPLACE FUNCTION public.is_room_owner(room_id UUID, user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rooms 
    WHERE rooms.id = $1 AND rooms.owner_id = $2
  );
$$;

-- Helper function to get room status
CREATE OR REPLACE FUNCTION public.get_room_status(room_id UUID)
RETURNS room_status
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT status FROM public.rooms WHERE id = $1;
$$;

-- RLS Policies for rooms
CREATE POLICY "Users can read rooms they are members of"
ON public.rooms FOR SELECT
TO authenticated
USING (public.is_room_member(id, auth.uid()));

CREATE POLICY "Room owners can update their rooms"
ON public.rooms FOR UPDATE
TO authenticated
USING (owner_id = auth.uid());

CREATE POLICY "Authenticated users can create rooms"
ON public.rooms FOR INSERT
TO authenticated
WITH CHECK (owner_id = auth.uid());

-- RLS Policies for room_members
CREATE POLICY "Users can read room members for rooms they are in"
ON public.room_members FOR SELECT
TO authenticated
USING (public.is_room_member(room_id, auth.uid()));

CREATE POLICY "Room members can update their own membership"
ON public.room_members FOR UPDATE
TO authenticated
USING (user_id = auth.uid() OR public.is_room_owner(room_id, auth.uid()));

CREATE POLICY "Users can join rooms"
ON public.room_members FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can leave rooms"
ON public.room_members FOR DELETE
TO authenticated
USING (user_id = auth.uid() OR public.is_room_owner(room_id, auth.uid()));

-- RLS Policies for stories
CREATE POLICY "Room members can read stories"
ON public.stories FOR SELECT
TO authenticated
USING (public.is_room_member(room_id, auth.uid()));

CREATE POLICY "Room members can manage stories"
ON public.stories FOR ALL
TO authenticated
USING (public.is_room_member(room_id, auth.uid()));

-- RLS Policies for votes
CREATE POLICY "Room members can read votes"
ON public.votes FOR SELECT
TO authenticated
USING (public.is_room_member(room_id, auth.uid()));

CREATE POLICY "Room members can vote when room is in voting status"
ON public.votes FOR INSERT
TO authenticated
WITH CHECK (
  public.is_room_member(room_id, auth.uid()) 
  AND public.get_room_status(room_id) = 'voting'
  AND user_id = auth.uid()
);

CREATE POLICY "Users can update their own votes"
ON public.votes FOR UPDATE
TO authenticated
USING (
  user_id = auth.uid() 
  AND public.is_room_member(room_id, auth.uid())
  AND public.get_room_status(room_id) = 'voting'
);

CREATE POLICY "Users can delete their own votes"
ON public.votes FOR DELETE
TO authenticated
USING (user_id = auth.uid() OR public.is_room_owner(room_id, auth.uid()));

-- RLS Policies for invites (public read for joining)
CREATE POLICY "Anyone can read invites to join rooms"
ON public.invites FOR SELECT
TO authenticated
USING (expires_at > now());

CREATE POLICY "Room owners can manage invites"
ON public.invites FOR ALL
TO authenticated
USING (public.is_room_owner(room_id, auth.uid()));

-- Enable realtime for all tables
ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE public.room_members;
ALTER PUBLICATION supabase_realtime ADD TABLE public.stories;
ALTER PUBLICATION supabase_realtime ADD TABLE public.votes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.invites;

-- Set replica identity for realtime
ALTER TABLE public.rooms REPLICA IDENTITY FULL;
ALTER TABLE public.room_members REPLICA IDENTITY FULL;
ALTER TABLE public.stories REPLICA IDENTITY FULL;
ALTER TABLE public.votes REPLICA IDENTITY FULL;
ALTER TABLE public.invites REPLICA IDENTITY FULL;

-- Create function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create triggers for automatic timestamp updates
CREATE TRIGGER update_rooms_updated_at
  BEFORE UPDATE ON public.rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_stories_updated_at
  BEFORE UPDATE ON public.stories
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();