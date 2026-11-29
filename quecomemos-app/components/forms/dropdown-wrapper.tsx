"use client";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { useState } from "react";
import React from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

interface DropdownWrapperProps extends React.ComponentPropsWithoutRef<"div"> {
  children: React.ReactNode;
  label: string;
  hideLabel?: boolean;
  defaultExpanded?: boolean;
}

export function DropdownWrapper({
  label,
  children,
  hideLabel = false,
  defaultExpanded = false,
  className,
  ...props
}: DropdownWrapperProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  return (
    <div className={cn("relative", className)} {...props}>
      {!hideLabel && (
        <Label className="mb-2 block text-sm font-medium text-foreground">{label}</Label>
      )}
      <div className="rounded-xl border border-border bg-background">
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-muted/60"
        >
          <span>{label}</span>
          {isExpanded ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </button>
        {isExpanded && (
          <div className="border-t border-border p-3 text-sm text-foreground">
            {children}
          </div>
        )}
      </div>
    </div>
  );
}
