"use client";
import { useEffect, useRef, useMemo, useState } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import {
  hasFormatting, loadHtml, plainToHtml, singleLineExtensions,
  type ActiveField, type FieldKind,
} from "./ReportFormat";

const PLACEHOLDER_CLS =
  "[&_.ProseMirror]:relative [&_.ProseMirror]:before:pointer-events-none [&_.ProseMirror]:before:absolute " +
  "[&_.ProseMirror]:before:left-0 [&_.ProseMirror]:before:top-0 [&_.ProseMirror]:before:opacity-40 " +
  "[&_.ProseMirror]:before:content-[attr(data-placeholder)]";

export function RichField({ kind, text, html, placeholder, disabled, onChange, onFlush, onActivate, onRelease }: {
  kind: Exclude<FieldKind, "body">;
  text: string;
  html?: string;
  placeholder?: string;
  disabled?: boolean;
  onChange: (text: string, html: string) => void;
  onFlush: () => void;
  onActivate: (a: ActiveField) => void;
  onRelease: (e: Editor) => void;
}) {
  const props = useRef({ onChange, onFlush, onActivate, onRelease, kind });
  useEffect(() => { props.current = { onChange, onFlush, onActivate, onRelease, kind }; });

  const [liveEmpty, setLiveEmpty] = useState<boolean | null>(null); 
  const empty = liveEmpty ?? !text.trim();
  const extensions = useMemo(() => singleLineExtensions(), []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content: html || plainToHtml(text),
    editable: !disabled,
    editorProps: {
      attributes: { spellcheck: "false", "data-placeholder": placeholder ?? "" },
      handleKeyDown: (_v, e) => e.key === "Enter",
    },
    onFocus: ({ editor: ed }) => props.current.onActivate({ editor: ed, kind: props.current.kind }),
    onUpdate: ({ editor: ed }) => {
      if (!ed.isFocused) return;
      const t = ed.getText().replace(/\s+/g, " ").trim();
      const raw = ed.getHTML();
      setLiveEmpty(!t);
      props.current.onChange(t, t && hasFormatting(raw) ? raw : "");
    },
    onBlur: ({ editor: ed }) => { props.current.onRelease(ed); props.current.onFlush(); setLiveEmpty(null); },
  });

  useEffect(() => { editor?.setEditable(!disabled); }, [editor, disabled]);

  useEffect(() => {
    if (!editor || editor.isFocused) return;
    const next = html || plainToHtml(text);
    if (editor.getHTML() !== next) loadHtml(editor, next);
  }, [editor, html, text]);

  return (
    <div className={`rp-field rp-field-${kind} ${empty && placeholder ? PLACEHOLDER_CLS : ""}`}>
      <EditorContent editor={editor} />
    </div>
  );
}