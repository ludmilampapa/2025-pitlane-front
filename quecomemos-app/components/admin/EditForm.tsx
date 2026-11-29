"use client";
import { Button } from "@/components/ui/button";
import { CustomCheckbox, DropdownWrapper, IconSelect } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState, useEffect } from "react";
import { useFoods, Food } from "@/lib/contexts/FoodsContext";
import { useGlobalNotification } from "@/lib/contexts/NotificationContext";
import { ConfirmationModal } from "@/components/modals";
import { useConfirmation } from "@/lib/hooks/useConfirmation";
import { SquarePen, Hexagon, Loader2, AlertCircle, Check } from "lucide-react";
import { API_BASE_URL } from "@/lib/config/api";

interface KorvenProduct {
  name: string;
}

interface EditFoodFormProps {
  food: Food;
  onSuccess: () => void;
}

function extractRestrictionIds(
  raw: Food["dietaryRestrictions"]
): { specificIds: number[]; isUniversal: boolean } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { specificIds: [], isUniversal: true };
  }
  let isUniversal = false;
  const specificIds: number[] = [];
  for (const item of raw) {
    if (typeof item === "number") {
      if (item === 0) isUniversal = true;
      else if (item > 0) specificIds.push(item);
    } else if (item) {
      const id = item.DietaryRestrictionID ?? 0;
      const name = (item.name || "").toLowerCase();
      if (id === 0 || name.includes("everyone")) {
        isUniversal = true;
      } else if (id > 0) {
        specificIds.push(id);
      }
    }
  }
  return { specificIds, isUniversal: isUniversal || specificIds.length === 0 };
}

export function EditFoodForm({ food, onSuccess }: EditFoodFormProps) {
  const { updateFood } = useFoods();
  const { showSuccess, showError } = useGlobalNotification();
  const { confirmation, handleConfirm, closeConfirmation } = useConfirmation();

  const initialRestrictionsInfo = extractRestrictionIds(food.dietaryRestrictions);

  const [foodName, setFoodName] = useState(food.name || "");
  const [kCal, setKCal] = useState<number>(food.kCal || 0);
  const [preferences, setPreferences] = useState<number[]>(
    food.preferences
      ?.map((p: { PreferenceID?: number } | number) =>
        typeof p === "number" ? p : p.PreferenceID || 0
      )
      .filter((id) => id > 0) || []
  );
  const [hasRestrictions, setHasRestrictions] = useState<boolean>(
    !initialRestrictionsInfo.isUniversal && initialRestrictionsInfo.specificIds.length > 0
  );
  const [restrictions, setRestrictions] = useState<number[]>(
    initialRestrictionsInfo.specificIds
  );
  const [icon, setIcon] = useState<string>(food.svgLink || "");
  const [isLoading, setIsLoading] = useState(false);

  // Validation states
  const [isCheckingName, setIsCheckingName] = useState(false);
  const [isDuplicateName, setIsDuplicateName] = useState(false);

  // External suggestions integration
  const [korvenProducts, setKorvenProducts] = useState<KorvenProduct[]>([]);
  const [selectedKorvenProduct, setSelectedKorvenProduct] = useState<string | null>(null);
  const [isKorvenInspired, setIsKorvenInspired] = useState(false);

  const hasConnectors = (name: string): boolean => {
    const connectors = ["con", "y", "de", "al", "en", "para", "sin", "a", "el", "la", "los", "las"];
    const words = name.toLowerCase().split(/\s+/);
    return words.some((word) => connectors.includes(word));
  };

  useEffect(() => {
    const fetchKorvenProducts = async () => {
      try {
        const response = await fetch("/api/korven-products", {
          method: "GET",
          headers: { Accept: "application/json" },
        });
        if (response.ok) {
          const products = (await response.json()) as KorvenProduct[];
          const filtered = products.filter((product) => {
            const type = (product as { type?: "meal" | "food" }).type;
            return type ? type === "food" : !hasConnectors(product.name);
          });
          setKorvenProducts(filtered);
        }
      } catch {
        // Optional suggestions
      }
    };

    void fetchKorvenProducts();
  }, []);

  useEffect(() => {
    const normalizedFoodName = foodName.toLowerCase().trim();
    const isInspired = korvenProducts.some(
      (product) => product.name.toLowerCase().trim() === normalizedFoodName
    );
    setIsKorvenInspired(isInspired);
    if (isInspired) {
      setSelectedKorvenProduct(foodName);
    }
  }, [foodName, korvenProducts]);

  useEffect(() => {
    const trimmedName = foodName.trim();

    if (!trimmedName || trimmedName.toLowerCase() === food.name.toLowerCase()) {
      setIsDuplicateName(false);
      return;
    }

    const timeoutId = setTimeout(async () => {
      setIsCheckingName(true);
      try {
        const response = await fetch(`${API_BASE_URL}/foods`);
        if (response.ok) {
          const allFoods: Food[] = await response.json();
          const exists = allFoods.some(
            (f) =>
              f.FoodID !== food.FoodID &&
              f.name?.toLowerCase() === trimmedName.toLowerCase()
          );
          setIsDuplicateName(exists);
        }
      } catch {
        // Ignore transient name lookup failure
      } finally {
        setIsCheckingName(false);
      }
    }, 500);

    return () => clearTimeout(timeoutId);
  }, [foodName, food.FoodID, food.name]);

  const isNameChanged = foodName.trim().toLowerCase() !== food.name.toLowerCase();

  const handleEditFood = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedName = foodName.trim();
    if (!trimmedName) {
      showError("Invalid Food Name", "Please enter a food name.");
      return;
    }

    if (isDuplicateName) {
      showError(
        "Duplicate Food Name",
        `A food named "${trimmedName}" already exists. Please choose a different name.`
      );
      return;
    }

    if (hasRestrictions && restrictions.length === 0) {
      showError(
        "Dietary Restrictions Required",
        'Please select at least one dietary restriction or switch to "No restrictions (For Everyone)".'
      );
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/foods/${food.FoodID}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          kCal,
          svgLink: icon,
          preferences,
          dietaryRestrictions: hasRestrictions ? restrictions : [],
          hasNoRestrictions: !hasRestrictions,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Failed to update food");
      }

      const updatedFood = await response.json();

      updateFood(food.FoodID, {
        name: trimmedName,
        kCal,
        svgLink: icon,
        preferences,
        dietaryRestrictions: hasRestrictions ? restrictions : [],
        ...updatedFood,
      });

      showSuccess(
        "Food Updated Successfully!",
        `"${trimmedName}" has been updated with your latest changes.`,
        <SquarePen className="w-8 h-8" />
      );

      setTimeout(() => {
        onSuccess();
      }, 600);
    } catch (err: unknown) {
      showError(
        "Failed to Update Food",
        err instanceof Error
          ? err.message
          : "An unexpected error occurred while updating the food item."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full">
      <form onSubmit={handleEditFood} className="space-y-5">
        {/* Food Name */}
        <div className="space-y-1.5">
          <Label
            htmlFor="edit-food-name"
            className="flex items-center gap-2 text-sm font-medium text-foreground"
          >
            Food Name
            {isKorvenInspired && (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                <Hexagon className="h-3 w-3 fill-primary/20" />
                TheMealDB
              </span>
            )}
          </Label>
          <Input
            id="edit-food-name"
            value={foodName}
            onChange={(e) => {
              setFoodName(e.target.value);
              if (selectedKorvenProduct && e.target.value !== selectedKorvenProduct) {
                setIsKorvenInspired(false);
                setSelectedKorvenProduct(null);
              }
            }}
            placeholder="Enter food name"
            disabled={isLoading}
            maxLength={100}
            required
            className={`h-10 rounded-xl border-border bg-background text-foreground placeholder:text-muted-foreground ${
              isDuplicateName ? "border-destructive focus-visible:ring-destructive" : ""
            }`}
          />
          {isCheckingName ? (
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              Checking availability...
            </p>
          ) : isDuplicateName ? (
            <p className="flex items-center gap-1 text-xs text-destructive">
              <AlertCircle className="h-3 w-3" />
              A food with this name already exists. Please choose a different name.
            </p>
          ) : isNameChanged && foodName.trim().length > 0 ? (
            <p className="flex items-center gap-1 text-xs text-primary">
              <Check className="h-3 w-3" />
              Food name is available
            </p>
          ) : null}
        </div>

        {/* Calories & Icon */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="space-y-1.5 sm:col-span-5">
            <Label htmlFor="edit-food-kcal" className="text-sm font-medium text-foreground">
              Calories per unit
            </Label>
            <Input
              id="edit-food-kcal"
              type="number"
              min={0}
              max={10000}
              value={kCal}
              onChange={(e) =>
                setKCal(Math.max(0, Math.min(10000, parseInt(e.target.value, 10) || 0)))
              }
              placeholder="Enter calories per unit"
              disabled={isLoading}
              className="h-10 rounded-xl border-border bg-background text-foreground placeholder:text-muted-foreground"
            />
            <p className="text-xs text-muted-foreground">Total: {kCal} kcal</p>
          </div>

          <div className="space-y-1.5 sm:col-span-7">
            <Label className="text-sm font-medium text-foreground">Icon</Label>
            <IconSelect value={icon} onSelectionChange={setIcon} />
          </div>
        </div>

        {/* Dietary Information */}
        <div className="space-y-4 border-t border-border pt-4">
          <div>
            <h4 className="text-sm font-semibold text-foreground">
              Dietary Information
            </h4>
            <p className="text-xs text-muted-foreground">
              Configure taste preferences and whether this food fits specific dietary restrictions.
            </p>
          </div>

          {/* Preferences */}
          <DropdownWrapper label="Preferences">
            <CustomCheckbox
              initialOptions={preferences}
              endpoint="preferences"
              onSelectionChange={setPreferences}
            />
          </DropdownWrapper>

          {/* Dietary Restrictions */}
          <div className="space-y-3">
            <Label className="block text-sm font-medium text-foreground">
              Does this food have dietary restrictions?
            </Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="outline"
                disabled={isLoading}
                onClick={() => {
                  setHasRestrictions(false);
                  setRestrictions([]);
                }}
                className={`h-10 rounded-xl text-xs font-semibold transition-colors ${
                  !hasRestrictions
                    ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted"
                }`}
              >
                No restrictions (For Everyone)
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isLoading}
                onClick={() => setHasRestrictions(true)}
                className={`h-10 rounded-xl text-xs font-semibold transition-colors ${
                  hasRestrictions
                    ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted"
                }`}
              >
                Has restrictions
              </Button>
            </div>

            {hasRestrictions && (
              <DropdownWrapper
                label={
                  restrictions.length > 0
                    ? `Select Dietary Restrictions (${restrictions.length} selected)`
                    : "Select Dietary Restrictions"
                }
                hideLabel
                defaultExpanded
              >
                <CustomCheckbox
                  initialOptions={restrictions}
                  endpoint="dietary-restrictions/excluding-for-everyone"
                  onSelectionChange={setRestrictions}
                />
              </DropdownWrapper>
            )}
          </div>
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <Button
            type="submit"
            disabled={
              isLoading ||
              confirmation.isLoading ||
              isDuplicateName ||
              isCheckingName ||
              !foodName.trim()
            }
            className="h-11 w-full rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {isLoading ? (
              <span className="inline-flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Updating...
              </span>
            ) : (
              "Update food"
            )}
          </Button>
        </div>
      </form>

      <ConfirmationModal
        isOpen={confirmation.isOpen}
        onClose={closeConfirmation}
        onConfirm={handleConfirm}
        type={confirmation.type}
        title={confirmation.title}
        message={confirmation.message}
        confirmText={confirmation.confirmText}
        cancelText={confirmation.cancelText}
        isLoading={confirmation.isLoading}
        customIcon={confirmation.customIcon}
      />
    </div>
  );
}
