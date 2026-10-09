import React, { useState } from 'react';
import { FlipHorizontal2, Loader2 } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { createReverseContour } from '@/lib/reverseContour';

export default function ReverseMenuItem({ figures, workPlane, onCreate, onError }) {
  const [busy, setBusy] = useState(false);
  const create = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    onError('');
    try {
      await new Promise((resolve) => setTimeout(resolve, 30));
      onCreate(createReverseContour(figures, workPlane));
    } catch (error) {
      onError(error.message || 'Не удалось создать негатив.');
    } finally {
      setBusy(false);
    }
  };
  return <DropdownMenuItem disabled={busy} onSelect={create} className="gap-2">
    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlipHorizontal2 className="w-4 h-4" />}
    {busy ? 'Создание негатива…' : 'Реверс (негатив)'}
  </DropdownMenuItem>;
}