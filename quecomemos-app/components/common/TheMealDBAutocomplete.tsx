'use client';

import { useEffect, useRef, useState } from 'react';
import { Hexagon, Loader2, Plus, Search } from 'lucide-react';

export interface TheMealDBProduct {
  name: string;
  type: 'meal' | 'food';
  category?: string;
  area?: string;
  thumb?: string;
  ingredients?: string[];
}

interface TheMealDBAutocompleteProps {
  type: 'meal' | 'food';
  value: string;
  onChange: (value: string) => void;
  onSelectSuggestion: (product: TheMealDBProduct) => void;
  onChooseCustom?: (customName: string) => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  required?: boolean;
  maxLength?: number;
  inputClassName?: string;
  disableCustomOption?: boolean;
  customOptionHint?: string;
}

export function TheMealDBAutocomplete({
  type,
  value,
  onChange,
  onSelectSuggestion,
  onChooseCustom,
  placeholder,
  disabled = false,
  id,
  required = false,
  maxLength,
  inputClassName = '',
  disableCustomOption = false,
  customOptionHint,
}: TheMealDBAutocompleteProps) {
  const [results, setResults] = useState<TheMealDBProduct[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const suppressFetchValueRef = useRef<string | null>(null);

  const trimmed = value.trim();
  const entityLabel = type === 'meal' ? 'meal' : 'food';

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (disabled || trimmed.length < 2) {
      setResults([]);
      setHasSearched(false);
      setIsSearching(false);
      return;
    }

    if (
      suppressFetchValueRef.current !== null &&
      suppressFetchValueRef.current.toLowerCase() === trimmed.toLowerCase()
    ) {
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `/api/korven-products?type=${type}&q=${encodeURIComponent(trimmed)}`,
          {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          }
        );
        if (!res.ok) {
          setResults([]);
        } else {
          const data = (await res.json()) as TheMealDBProduct[];
          setResults(Array.isArray(data) ? data : []);
        }
        setHasSearched(true);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setResults([]);
          setHasSearched(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [trimmed, type, disabled]);

  const hasExactMatch = results.some(
    (item) => item.name.trim().toLowerCase() === trimmed.toLowerCase()
  );

  const showDropdown = !disabled && isOpen && trimmed.length >= 2;

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          id={id}
          type="text"
          value={value}
          required={required}
          disabled={disabled}
          maxLength={maxLength}
          autoComplete="off"
          placeholder={
            placeholder ||
            (type === 'meal'
              ? 'Type a meal name (searches TheMealDB)...'
              : 'Type a food name (searches TheMealDB)...')
          }
          onFocus={() => {
            if (trimmed.length >= 2) {
              setIsOpen(true);
            }
          }}
          onChange={(e) => {
            suppressFetchValueRef.current = null;
            onChange(e.target.value);
            setIsOpen(e.target.value.trim().length >= 2);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
          className={`${inputClassName} pr-9`}
        />
        <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground">
          {isSearching ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          ) : (
            <Search className="h-4 w-4 opacity-70" />
          )}
        </div>
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
          <div className="flex items-center justify-between border-b border-border/70 bg-muted/40 px-3 py-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Hexagon className="h-3.5 w-3.5 text-primary fill-primary/15" />
              TheMealDB Suggestions
            </span>
            {isSearching && (
              <span className="text-[11px] text-primary">Searching...</span>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto">
            {isSearching && results.length === 0 ? (
              <div className="flex items-center justify-center gap-2 px-3 py-4 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                Searching TheMealDB for &ldquo;{trimmed}&rdquo;...
              </div>
            ) : results.length > 0 ? (
              <div className="divide-y divide-border/50">
                {results.map((product) => (
                  <button
                    key={`${product.type}-${product.name}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      suppressFetchValueRef.current = product.name;
                      setIsOpen(false);
                      onSelectSuggestion(product);
                    }}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-muted/70"
                  >
                    {product.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={product.thumb}
                        alt={product.name}
                        loading="lazy"
                        className={`h-9 w-9 shrink-0 rounded-md border border-border/60 bg-background ${
                          type === 'meal' ? 'object-cover' : 'object-contain p-0.5'
                        }`}
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border/60 bg-muted">
                        <Hexagon className="h-4 w-4 text-primary" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-foreground">{product.name}</div>
                      {type === 'meal' && (product.category || product.area) ? (
                        <div className="truncate text-xs text-muted-foreground">
                          {[product.category, product.area].filter(Boolean).join(' · ')}
                        </div>
                      ) : (
                        <div className="truncate text-xs text-muted-foreground">
                          TheMealDB {entityLabel}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      Use
                    </span>
                  </button>
                ))}
              </div>
            ) : hasSearched ? (
              <div className="px-3 py-3 text-xs text-muted-foreground">
                No matches found in TheMealDB for &ldquo;<strong className="text-foreground">{trimmed}</strong>&rdquo;.
              </div>
            ) : null}

            {hasSearched && !hasExactMatch && !disableCustomOption && (
              <div className="border-t border-border bg-muted/25 p-2">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    suppressFetchValueRef.current = trimmed;
                    setIsOpen(false);
                    onChooseCustom?.(trimmed);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-left text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                >
                  <Plus className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {customOptionHint ||
                      `Create "${trimmed}" as a new custom ${entityLabel}`}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
