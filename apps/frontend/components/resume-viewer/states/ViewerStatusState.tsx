'use client';

import React from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ViewerProcessingStatus } from '@/lib/utils/resume-viewer-helpers';

interface ViewerStatusStateProps {
  loading: boolean;
  error: string | null;
  processingStatus: ViewerProcessingStatus | null;
  isRetrying: boolean;
  labels: {
    loading: string;
    notFound: string;
    processing: string;
    retry: string;
    deleteStartOver: string;
    returnDashboard: string;
  };
  onRetry: () => void;
  onDelete: () => void;
  onBack: () => void;
}

/** Loading, processing, failed, and not-found states for the Resume Detail viewer. */
export function ViewerStatusState(props: ViewerStatusStateProps): React.ReactElement {
  const { labels } = props;
  if (props.loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background">
        <Loader2 className="w-10 h-10 animate-spin text-primary mb-4" />
        <p className="text-sm font-bold uppercase text-primary">{labels.loading}</p>
      </div>
    );
  }

  const isProcessing = props.processingStatus === 'processing';
  const isFailed = props.processingStatus === 'failed';
  const cardTone = isProcessing
    ? 'bg-primary/5 border-blue-200'
    : isFailed
      ? 'bg-[#fdf5ec] border-orange-200'
      : 'bg-[#fdf3f2] border-red-200';

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background p-4">
      <div className={`rounded-xl border p-6 text-center max-w-md shadow-sw-default ${cardTone}`}>
        <div className="flex justify-center mb-4">
          {isProcessing ? (
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          ) : (
            <AlertCircle className={`w-8 h-8 ${isFailed ? 'text-orange-600' : 'text-red-600'}`} />
          )}
        </div>
        <p
          className={`font-bold mb-4 ${
            isProcessing ? 'text-primary' : isFailed ? 'text-orange-700' : 'text-red-700'
          }`}
        >
          {props.error || labels.notFound}
        </p>
        <div className="flex flex-col gap-2">
          {isFailed && (
            <>
              <Button onClick={props.onRetry} disabled={props.isRetrying}>
                {props.isRetrying ? labels.processing : labels.retry}
              </Button>
              <Button variant="destructive" onClick={props.onDelete}>
                {labels.deleteStartOver}
              </Button>
            </>
          )}
          <Button variant="outline" onClick={props.onBack}>
            {labels.returnDashboard}
          </Button>
        </div>
      </div>
    </div>
  );
}
