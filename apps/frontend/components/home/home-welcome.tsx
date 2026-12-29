'use client';

import React from 'react';
import { useMatchboardJob } from '@/hooks/use-matchboard-job';
import { HomeHeader } from '@/components/home/layout/HomeHeader';
import { HomeHeroHeader } from '@/components/home/layout/HomeHeroHeader';
import { HomeFooter } from '@/components/home/layout/HomeFooter';
import { JobTargetList } from '@/components/home/matchboard/JobTargetList';
import { EngineHubCard } from '@/components/home/matchboard/EngineHubCard';
import { DiffOutputCard } from '@/components/home/matchboard/DiffOutputCard';
import { ModulesDock } from '@/components/home/sections/ModulesDock';
import { FeaturesGrid } from '@/components/home/sections/FeaturesGrid';
import { WorkflowSection } from '@/components/home/sections/WorkflowSection';
import { CtaBanner } from '@/components/home/CtaBanner';

/** Taylor welcome screen ("The Matchboard") composed from modular sections. */
export function HomeWelcome(): React.ReactElement {
  const { jobs, activeKey, activeJob, selectJob } = useMatchboardJob();

  return (
    <div className="min-h-screen flex flex-col bg-background text-ink antialiased">
      <HomeHeader />
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10 md:py-14 flex flex-col gap-12">
        <HomeHeroHeader />
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <JobTargetList jobs={jobs} activeKey={activeKey} onSelect={selectJob} />
          <EngineHubCard job={activeJob} />
          <DiffOutputCard job={activeJob} />
        </section>
        <ModulesDock />
        <FeaturesGrid />
        <WorkflowSection />
        <CtaBanner />
      </main>
      <HomeFooter />
    </div>
  );
}
