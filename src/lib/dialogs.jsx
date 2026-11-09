// Brauzerin alert/confirm/prompt pəncərələri əvəzinə tətbiqin öz dialoqları və bildirişləri.
// İstifadə: await confirmDialog({...}) → true/false, await promptDialog({...}) → mətn və ya null,
// notify("...") → küncdə bildiriş. DialogHost App-də bir dəfə qoyulur.
import React, { useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/use-toast";
import { tr } from "@/lib/i18n";

let show = null;
const queue = [];

function open(request) {
  return new Promise((resolve) => {
    const item = { ...request, resolve };
    if (show) show(item);
    else queue.push(item);
  });
}

export const confirmDialog = ({ title, description = "", confirmText, cancelText, destructive = false }) =>
  open({ kind: "confirm", title, description, confirmText, cancelText, destructive });

export const promptDialog = ({ title, description = "", defaultValue = "", confirmText, placeholder = "" }) =>
  open({ kind: "prompt", title, description, defaultValue, confirmText, placeholder });

// variant: "success" | "error" | "info"
export function notify(message, variant = "info", title) {
  toast({
    title: title || undefined,
    description: message,
    variant: variant === "error" ? "destructive" : "default",
    duration: variant === "error" ? 8000 : 3500,
  });
}

export function DialogHost() {
  const [item, setItem] = useState(null);
  const [value, setValue] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    show = (next) => {
      setValue(next.defaultValue || "");
      setItem(next);
    };
    if (queue.length) show(queue.shift());
    return () => {
      show = null;
    };
  }, []);

  const close = (result) => {
    item?.resolve(result);
    setItem(null);
    if (queue.length) setTimeout(() => show?.(queue.shift()), 0);
  };

  const confirm = () => close(item.kind === "prompt" ? (value.trim() ? value.trim() : null) : true);
  const cancel = () => close(item?.kind === "prompt" ? null : false);

  return (
    <AlertDialog open={!!item} onOpenChange={(isOpen) => { if (!isOpen && item) cancel(); }}>
      <AlertDialogContent onOpenAutoFocus={(e) => { if (item?.kind === "prompt") { e.preventDefault(); setTimeout(() => inputRef.current?.select(), 0); } }}>
        <AlertDialogHeader>
          <AlertDialogTitle>{item?.title}</AlertDialogTitle>
          {item?.description ? <AlertDialogDescription>{item.description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        {item?.kind === "prompt" && (
          <Input
            ref={inputRef}
            value={value}
            placeholder={item.placeholder}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); confirm(); } }}
          />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel onClick={(e) => { e.preventDefault(); cancel(); }}>{item?.cancelText || tr("Отмена")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => { e.preventDefault(); confirm(); }}
            disabled={item?.kind === "prompt" && !value.trim()}
            className={item?.destructive ? "bg-red-600 hover:bg-red-700" : undefined}
          >
            {item?.confirmText || "OK"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
