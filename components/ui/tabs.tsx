"use client";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils/cn";

export const Tabs = TabsPrimitive.Root;
/**
 * A143: scrolls sideways itself rather than making the page do it.
 *
 * Five tabs come to 432px, which is wider than a phone - Settings and Menu
 * visibility both pushed the whole page out and every screen scrolled. The row
 * is `flex` so the tabs keep their own widths and the row carries the overflow;
 * the scrollbar is hidden because a rounded pill with a bar through it looks
 * broken, and the tabs are plainly cut off at the edge, which is the hint.
 */
export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        "flex h-10 max-w-full items-center gap-1 overflow-x-auto rounded-full bg-muted p-1",
        "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:inline-flex sm:max-w-none sm:overflow-visible",
        className,
      )}
      {...props}
    />
  );
}
export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn("inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-3.5 text-sm font-medium text-muted-foreground transition-all data-[state=active]:bg-foreground data-[state=active]:text-background data-[state=active]:shadow-sm", className)}
      {...props}
    />
  );
}
export function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("mt-4 focus-visible:outline-none", className)} {...props} />;
}
