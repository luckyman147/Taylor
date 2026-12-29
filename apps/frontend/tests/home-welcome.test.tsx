import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { HomeWelcome } from '@/components/home/home-welcome';

describe('HomeWelcome (The Matchboard)', () => {
  it('renders the hero headline, primary CTAs, and workspace modules', () => {
    render(<HomeWelcome />);

    expect(
      screen.getByRole('heading', { name: /One master resume\.\s*Matched\s*to every job\./i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Get Started/i })).toHaveAttribute(
      'href',
      '/dashboard'
    );
    expect(screen.getByRole('link', { name: /Tailor Resume/i })).toHaveAttribute('href', '/tailor');
    expect(screen.getByRole('link', { name: /Create Resume/i })).toHaveAttribute(
      'href',
      '/resume-wizard'
    );
    expect(screen.getByRole('link', { name: /Scrape Jobs/i })).toHaveAttribute(
      'href',
      '/job-scraper'
    );
  });

  it('switches matchboard signals and diff output when another job is selected', () => {
    render(<HomeWelcome />);

    expect(screen.getByText('Full-Stack @ Stravos')).toBeInTheDocument();
    expect(screen.getByText('62% -> 94%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Senior Frontend Dev/i }));

    expect(screen.getByText('Senior Frontend @ Oodrive')).toBeInTheDocument();
    expect(screen.getByText('58% -> 91%')).toBeInTheDocument();
    expect(screen.getByText('React 19')).toBeInTheDocument();
  });

  it('renders Features, How It Works, CTA banner, and Footer sections', () => {
    render(<HomeWelcome />);

    expect(screen.getByText(/Built for every stage of the job search/i)).toBeInTheDocument();
    expect(screen.getByText(/Four steps\. Zero fluff\./i)).toBeInTheDocument();
    expect(screen.getByText(/Your next job deserves a tailored resume/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Launch Taylor/i })).toHaveAttribute(
      'href',
      '/dashboard'
    );
  });
});
