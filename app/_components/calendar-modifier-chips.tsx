// What sits at the end of the calendar's date row: List | Hours on Day and
// Week, and Filters if it's turned on (Settings → Calendar) or hiding something.

import { CalendarFiltersButton } from "./calendar-filters-button";
import { HoursSwitch } from "./hours-switch";

export function CalendarModifierChips({
  hours,
  filters,
  allTagNames,
  activeHiddenTags,
}: {
  hours: boolean;
  filters: boolean;
  allTagNames: string[];
  activeHiddenTags: string[];
}) {
  const showFilters = filters || activeHiddenTags.length > 0;
  if (!hours && !showFilters) return null;
  return (
    <div className="flex items-center gap-1.5">
      {showFilters && <CalendarFiltersButton allTags={allTagNames} activeHidden={activeHiddenTags} />}
      {hours && <HoursSwitch />}
    </div>
  );
}
