'use client';

import React from 'react';
import { ArrowLeft, Download, Edit, MessagesSquare, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EditableTitle } from '@/components/resume-viewer/header/EditableTitle';

interface ViewerTopBarProps {
  title: string | null;
  titlePlaceholder: string;
  isMasterResume: boolean;
  isTailoredResume: boolean;
  isDownloading: boolean;
  labels: {
    back: string;
    enhance: string;
    edit: string;
    interviewPrep: string;
    download: string;
    generating: string;
  };
  onBack: () => void;
  onRename: (nextTitle: string) => void;
  onEnhance: () => void;
  onEdit: () => void;
  onInterviewPrep: () => void;
  onDownload: () => void;
}

/** Sticky top command bar for the Resume Detail viewer. */
export function ViewerTopBar(props: ViewerTopBarProps): React.ReactElement {
  const { labels } = props;
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm no-print">
      <div className="max-w-7xl mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="outline" size="sm" onClick={props.onBack}>
            <ArrowLeft className="w-4 h-4" />
            {labels.back}
          </Button>
          <div className="h-5 w-px bg-border hidden sm:block" />
          {props.isMasterResume ? (
            <h1 className="font-serif text-xl sm:text-2xl font-bold text-ink truncate">
              {props.title || labels.enhance}
            </h1>
          ) : (
            <EditableTitle
              title={props.title}
              placeholder={props.titlePlaceholder}
              onSave={props.onRename}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {props.isMasterResume && (
            <Button size="sm" onClick={props.onEnhance}>
              <Sparkles className="w-4 h-4" />
              {labels.enhance}
            </Button>
          )}
          {props.isTailoredResume && (
            <Button variant="outline" size="sm" onClick={props.onInterviewPrep}>
              <MessagesSquare className="w-4 h-4" />
              {labels.interviewPrep}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={props.onEdit}>
            <Edit className="w-4 h-4" />
            {labels.edit}
          </Button>
          <Button
            variant="success"
            size="sm"
            onClick={props.onDownload}
            disabled={props.isDownloading}
          >
            <Download className="w-4 h-4" />
            {props.isDownloading ? labels.generating : labels.download}
          </Button>
        </div>
      </div>
    </header>
  );
}
