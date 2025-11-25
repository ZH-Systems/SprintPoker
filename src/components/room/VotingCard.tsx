import React from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface VotingCardProps {
  value: string;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}

export const VotingCard = React.memo(({ value, selected, disabled, onClick }: VotingCardProps) => {
  return (
    <Button
      variant="outline"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "w-full h-20 text-lg font-semibold transition-all duration-300 ease-out",
        "hover:scale-105 hover:shadow-md active:scale-95",
        selected && "bg-primary text-primary-foreground border-primary scale-105 shadow-xl ring-2 ring-primary/30",
        disabled && "opacity-50 cursor-not-allowed hover:scale-100 hover:shadow-none active:scale-100"
      )}
    >
      {value}
    </Button>
  );
});

VotingCard.displayName = 'VotingCard';