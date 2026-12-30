"use client";

import { closestCenter, DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { motion } from "framer-motion";
import { useState, type ReactNode } from "react";
import { cn, SPRING } from "@/lib/utils";

interface Item {
  id: string;
  /** Read out while the item is moved with the keyboard. */
  name: string;
}

function Cell({ item, lifted, onOpen, actions, children }: { item: Item; lifted: boolean; onOpen?: (id: string) => void; actions: ReactNode; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: item.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("group relative touch-manipulation", lifted && "opacity-30")}>
      <div {...attributes} {...listeners} onClick={() => onOpen?.(item.id)} aria-label={`${item.name}. Press space to move it.`} className="cursor-grab rounded-xl active:cursor-grabbing">{children}</div>
      {actions}
    </li>
  );
}

/**
 * A grid whose cards can be put in order with a mouse, a finger (hold, then drag), or the keyboard.
 * `actions` sits on top of the card but outside of it, so that a press on a button does not start a drag.
 */
export function SortableGrid<T extends Item>({ items, onOrder, onOpen, render, actions, after }: { items: readonly T[]; onOrder: (ids: string[]) => void; onOpen?: (id: string) => void; render: (item: T, index: number) => ReactNode; actions?: (item: T, index: number) => ReactNode; after?: ReactNode }) {
  const [active, setActive] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short hold tells moving a card from scrolling the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map((item) => item.id);
  const moving = items.findIndex((item) => item.id === active);
  return (
    <DndContext
      id="pages"
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={(event) => setActive(String(event.active.id))}
      onDragCancel={() => setActive(null)}
      onDragEnd={({ active: from, over }) => {
        setActive(null);
        if (over && from.id !== over.id) onOrder(arrayMove(ids, ids.indexOf(String(from.id)), ids.indexOf(String(over.id))));
      }}
    >
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-4 gap-y-5 md:grid-cols-[repeat(auto-fill,minmax(156px,1fr))] md:gap-x-5">
          {items.map((item, index) => (
            <Cell key={item.id} item={item} lifted={item.id === active} onOpen={onOpen} actions={active === null ? actions?.(item, index) : null}>
              {render(item, index)}
            </Cell>
          ))}
          {after}
        </ul>
      </SortableContext>
      <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(0.2, 1.2, 0.4, 1)" }}>
        {moving >= 0 ? <motion.div initial={{ scale: 1, rotate: 0 }} animate={{ scale: 1.05, rotate: 2 }} transition={SPRING}>{render(items[moving]!, moving)}</motion.div> : null}
      </DragOverlay>
    </DndContext>
  );
}
