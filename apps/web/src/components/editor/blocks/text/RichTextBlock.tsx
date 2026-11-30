'use client';

import type { JSONContent } from '@tiptap/react';
import dynamic from 'next/dynamic';
import { FileText } from 'lucide-react';
import { defineBlock } from '../types';
import { RichText } from '../RichText';

// Loaded on demand: TipTap/ProseMirror are ~150 KB gzipped and only the lesson editor needs them. The block
// registry is also imported by the student lesson and exam pages, which must not download the editor.
const RichTextEditor = dynamic(() => import('../../RichTextEditor').then((m) => m.RichTextEditor), {
  ssr: false,
  loading: () => <div className="min-h-[100px] rounded-lg border border-border bg-muted/20 animate-pulse" />,
});

export interface RichTextData {
  doc: JSONContent;
}

const emptyDoc = (): JSONContent => ({ type: 'doc', content: [{ type: 'paragraph' }] });

export const RichTextBlock = defineBlock<RichTextData>({
  type: 'text',
  label: 'Texto',
  description: 'Párrafo con formato enriquecido',
  icon: FileText,
  category: 'text',
  keywords: ['texto', 'parrafo', 'rich text', 'negrita', 'lista'],
  createDefault: () => ({ doc: emptyDoc() }),
  Editor: ({ data, onChange }) => (
    <div className="min-h-[100px]">
      <RichTextEditor content={data.doc ?? emptyDoc()} onChange={(doc) => onChange({ doc })} />
    </div>
  ),
  Renderer: ({ data }) => (
    <div className="max-w-none">
      <RichText content={data.doc} />
    </div>
  ),
});
