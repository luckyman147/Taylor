'use client';

import React from 'react';
import { ResumeBuilder } from '@/components/builder/resume-builder';

export default function BuilderPage() {
  return (
    <div className="min-h-screen bg-white">
      <ResumeBuilder />
    </div>
  );
}
