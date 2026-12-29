import React from 'react';
import { WELCOME_FEATURES } from '@/components/home/data/welcome-sections';

/** Six-card capabilities grid ("What you get") in Taylor's card system. */
export function FeaturesGrid(): React.ReactElement {
  return (
    <section className="pt-6 border-t border-border">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-primary">
            WHAT YOU GET
          </div>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Built for every stage of the job search.
          </h2>
        </div>
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-soft">
          6 Core Capabilities
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {WELCOME_FEATURES.map((feat) => (
          <div
            key={feat.title}
            className={
              feat.featured
                ? 'rounded-xl bg-primary text-white p-6 shadow-sw-lg flex flex-col justify-between'
                : 'rounded-xl border border-border bg-background p-6 hover:border-primary/60 hover:shadow-sw-sm transition-all'
            }
          >
            <div>
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-bold uppercase tracking-wider ${feat.tagColor}`}>
                  {feat.tag}
                </span>
                <span className={`w-1.5 h-1.5 ${feat.dotColor}`} />
              </div>
              <h3 className="mt-4 text-sm font-bold uppercase tracking-wide">{feat.title}</h3>
              <p
                className={`mt-2 text-xs leading-relaxed ${
                  feat.featured ? 'text-white/75' : 'text-ink-soft'
                }`}
              >
                {feat.desc}
              </p>
            </div>
            {feat.featured && (
              <div className="mt-5 pt-3 border-t border-white/15 text-[11px] text-white/80">
                Zero-hallucination diff mode
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
