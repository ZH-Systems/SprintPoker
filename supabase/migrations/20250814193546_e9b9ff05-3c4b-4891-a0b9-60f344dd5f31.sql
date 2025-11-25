-- Fix RLS policies for rooms table to allow authenticated users to create rooms
DROP POLICY IF EXISTS "Authenticated users can create rooms" ON public.rooms;
DROP POLICY IF EXISTS "allow authenticated inserts on rooms" ON public.rooms;

-- Create single, clear policy for room creation
CREATE POLICY "Users can create their own rooms" 
ON public.rooms 
FOR INSERT 
WITH CHECK (auth.uid() IS NOT NULL AND owner_id = auth.uid());