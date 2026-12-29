'use client';

import React, { useState } from 'react';
import { Pencil } from 'lucide-react';

interface EditableTitleProps {
  title: string | null;
  placeholder: string;
  onSave: (nextTitle: string) => void;
}

/** Inline Newsreader serif title editor for tailored resumes. */
export function EditableTitle({
  title,
  placeholder,
  onSave,
}: EditableTitleProps): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const commit = () => {
    onSave(draft);
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(false);
        }}
        autoFocus
        maxLength={80}
        placeholder={placeholder}
        className="font-serif text-xl sm:text-2xl font-bold border-b border-ink bg-transparent outline-none w-full max-w-md px-0 py-0.5"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(title || '');
        setEditing(true);
      }}
      className="group flex items-center gap-2 cursor-pointer bg-transparent border-none p-0 min-w-0"
    >
      <h1
        className={`font-serif text-xl sm:text-2xl font-bold truncate border-b-2 border-transparent group-hover:border-ink transition-colors ${
          !title ? 'text-steel-grey' : 'text-ink'
        }`}
      >
        {title || placeholder}
      </h1>
      <Pencil
        className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
          title ? 'opacity-0 group-hover:opacity-60' : 'opacity-40 group-hover:opacity-60'
        }`}
      />
    </button>
  );
}
