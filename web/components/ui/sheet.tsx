"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";

export const Sheet = Dialog.Root;
export const SheetTrigger = Dialog.Trigger;
export const SheetClose = Dialog.Close;

/** Panel that slides in from the right. Radix traps focus and closes it on Escape. */
export function SheetContent({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="sheet-overlay fixed inset-0 z-50 bg-black/60" />
      <Dialog.Content
        aria-describedby={undefined}
        className="sheet fixed inset-y-0 right-0 z-50 flex w-[min(20rem,88vw)] flex-col gap-6 overflow-y-auto border-0 border-l border-solid border-line bg-gunmetal-deep p-5"
      >
        <div className="flex items-center justify-between">
          <Dialog.Title className="m-0 text-base font-medium text-soft">{title}</Dialog.Title>
          <Dialog.Close asChild>
            <Button variant="glass" size="icon" aria-label="Close menu"><X aria-hidden size={20} /></Button>
          </Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  );
}
