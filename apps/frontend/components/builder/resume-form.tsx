'use client';

import React from 'react';
import {
  ResumeData,
  PersonalInfo,
  SectionMeta,
  CustomSection,
} from '@/components/dashboard/resume-component';
import { PersonalInfoForm } from './forms/personal-info-form';
import { SummaryForm } from './forms/summary-form';
import { ExperienceForm } from './forms/experience-form';
import { EducationForm } from './forms/education-form';
import { ProjectsForm } from './forms/projects-form';
import { CertificationsForm } from './forms/certifications-form';
import { AwardsForm } from './forms/awards-form';
import { SkillsForm } from './forms/skills-form';
import { LanguagesForm } from './forms/languages-form';
import { SectionHeader } from './section-header';
import { GenericTextForm } from './forms/generic-text-form';
import { GenericItemForm } from './forms/generic-item-form';
import { GenericListForm } from './forms/generic-list-form';
import {
  getAllSections,
  renameSection,
  toggleSectionVisibility,
  deleteSection,
  setSectionIcon,
} from '@/lib/utils/section-helpers';
import { useTranslations } from '@/lib/i18n';
import { TranslatePointsButton } from './translate-points-button';
import { applySectionTexts, extractSectionTexts } from '@/lib/utils/section-translate';
import { FileInput } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { sectionImportFilter, type ImportItem } from '@/lib/utils/resume-import';

/** Sections whose form renders the import button inline with its add buttons. */
const INLINE_IMPORT_KEYS = new Set([
  'workExperience',
  'education',
  'personalProjects',
  'certifications',
  'awards',
]);

interface ResumeFormProps {
  resumeData: ResumeData;
  onUpdate: (data: ResumeData) => void;
  outputLanguage: string;
  resumeId?: string;
  /** Show only this section (expanded). Unknown ids fall back to the first section. */
  activeSectionId?: string;
  /** Opens the import dialog limited to the items of one section. */
  onImportFromResume?: (filter: (item: ImportItem) => boolean) => void;
}

export const ResumeForm: React.FC<ResumeFormProps> = ({
  resumeData,
  onUpdate,
  outputLanguage,
  resumeId,
  activeSectionId,
  onImportFromResume,
}) => {
  const { t } = useTranslations();

  /** "Add from another resume" button, styled like the sections' other add buttons. */
  const importButton = (section: SectionMeta): React.ReactNode => {
    const filter = onImportFromResume ? sectionImportFilter(section.key, !section.isDefault) : null;
    if (!onImportFromResume || !filter) return null;
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => onImportFromResume(filter)}
        className="rounded-lg border-ink hover:bg-primary hover:text-white transition-colors"
      >
        <FileInput className="w-4 h-4 mr-2" aria-hidden="true" />{' '}
        {t('builder.redesign.import.sectionButton')}
      </Button>
    );
  };

  /** Own row, for sections whose form has no add-button row to sit in. */
  const importRow = (section: SectionMeta): React.ReactNode => {
    const button = importButton(section);
    return button ? <div className="mb-4 flex justify-end">{button}</div> : null;
  };

  // Use getAllSections for form - shows ALL sections including hidden ones
  // (Hidden sections are editable but marked with visual indicator)
  const allSections = getAllSections(resumeData);
  const focused = activeSectionId !== undefined;
  const visibleSections = focused
    ? [allSections.find((s) => s.id === activeSectionId) ?? allSections[0]].filter(Boolean)
    : allSections;

  // Handle section metadata updates
  const handleSectionMetaUpdate = (sections: SectionMeta[]) => {
    onUpdate({
      ...resumeData,
      sectionMeta: sections,
    });
  };

  // Handler for section rename
  const handleRename = (sectionId: string, newName: string) => {
    handleSectionMetaUpdate(renameSection(allSections, sectionId, newName));
  };

  // Handler for section delete
  const handleDelete = (sectionId: string) => {
    const section = allSections.find((s) => s.id === sectionId);
    if (!section) return;

    if (section.isDefault) {
      // For default sections, just hide them
      handleToggleVisibility(sectionId);
    } else {
      // For custom sections, remove from both sectionMeta and customSections
      const { sectionMeta, customSections } = deleteSection(resumeData, sectionId);
      onUpdate({
        ...resumeData,
        sectionMeta,
        customSections,
      });
    }
  };

  // Handler for section icon change (undefined resets to the default icon)
  const handleIconChange = (sectionId: string, icon: string | undefined) => {
    handleSectionMetaUpdate(setSectionIcon(allSections, sectionId, icon));
  };

  // Handler for section visibility toggle
  const handleToggleVisibility = (sectionId: string) => {
    handleSectionMetaUpdate(toggleSectionVisibility(allSections, sectionId));
  };

  // Section-level translate: translates every text field of the section at once.
  const renderTranslateBar = (section: SectionMeta): React.ReactNode => {
    const texts = extractSectionTexts(resumeData, section);
    if (texts.length === 0) return null;
    return (
      <div className="mb-4 flex justify-end">
        <TranslatePointsButton
          points={texts}
          onTranslated={(translated) =>
            onUpdate(applySectionTexts(resumeData, section, translated))
          }
        />
      </div>
    );
  };

  // Render default section forms
  const renderDefaultSection = (section: SectionMeta) => {
    const isPersonalInfo = section.id === 'personalInfo';

    // Render content based on section key
    const renderContent = () => {
      switch (section.key) {
        case 'personalInfo':
          return (
            <PersonalInfoForm
              data={resumeData.personalInfo || ({} as PersonalInfo)}
              onChange={(data) => onUpdate({ ...resumeData, personalInfo: data })}
            />
          );

        case 'summary':
          return (
            <SummaryForm
              value={resumeData.summary || ''}
              onChange={(value) => onUpdate({ ...resumeData, summary: value })}
            />
          );

        case 'workExperience':
          return (
            <ExperienceForm
              extraActions={importButton(section)}
              data={resumeData.workExperience || []}
              onChange={(data) => onUpdate({ ...resumeData, workExperience: data })}
            />
          );

        case 'education':
          return (
            <EducationForm
              extraActions={importButton(section)}
              data={resumeData.education || []}
              onChange={(data) => onUpdate({ ...resumeData, education: data })}
            />
          );

        case 'personalProjects':
          return (
            <ProjectsForm
              extraActions={importButton(section)}
              data={resumeData.personalProjects || []}
              onChange={(data) => onUpdate({ ...resumeData, personalProjects: data })}
              outputLanguage={outputLanguage}
              resumeId={resumeId}
            />
          );

        case 'certifications':
          return (
            <CertificationsForm
              extraActions={importButton(section)}
              data={resumeData.additional?.certificationsTraining ?? []}
              onChange={(data) =>
                onUpdate({
                  ...resumeData,
                  additional: { ...(resumeData.additional ?? {}), certificationsTraining: data },
                })
              }
            />
          );

        case 'awards':
          return (
            <AwardsForm
              extraActions={importButton(section)}
              data={resumeData.additional?.awards ?? []}
              onChange={(data) =>
                onUpdate({
                  ...resumeData,
                  additional: { ...(resumeData.additional ?? {}), awards: data },
                })
              }
            />
          );

        case 'skills':
          return (
            <SkillsForm
              data={
                resumeData.additional || {
                  technicalSkills: [],
                  languages: [],
                  certificationsTraining: [],
                  awards: [],
                }
              }
              onChange={(data) => onUpdate({ ...resumeData, additional: data })}
            />
          );

        case 'languages':
          return (
            <LanguagesForm
              data={resumeData.additional?.languages ?? []}
              onChange={(data) =>
                onUpdate({
                  ...resumeData,
                  additional: { ...(resumeData.additional ?? {}), languages: data },
                })
              }
            />
          );

        default:
          return null;
      }
    };

    // The form components provide their own container styling
    return (
      <SectionHeader
        section={section}
        onRename={(name) => handleRename(section.id, name)}
        onDelete={() => handleDelete(section.id)}
        onToggleVisibility={() => handleToggleVisibility(section.id)}
        onIconChange={(icon) => handleIconChange(section.id, icon)}
        canDelete={isPersonalInfo ? false : true}
        defaultExpanded={focused}
      >
        {!INLINE_IMPORT_KEYS.has(section.key) && importRow(section)}
        {renderTranslateBar(section)}
        {renderContent()}
      </SectionHeader>
    );
  };

  // Render custom section forms
  const renderCustomSection = (section: SectionMeta) => {
    const customSection = resumeData.customSections?.[section.key];

    const updateCustomSection = (updates: Partial<CustomSection>) => {
      onUpdate({
        ...resumeData,
        customSections: {
          ...resumeData.customSections,
          [section.key]: {
            ...customSection,
            sectionType: section.sectionType,
            ...updates,
          } as CustomSection,
        },
      });
    };

    const renderContent = () => {
      switch (section.sectionType) {
        case 'text':
          return (
            <GenericTextForm
              value={customSection?.text || ''}
              onChange={(value) => updateCustomSection({ text: value })}
              label={t('builder.customSections.contentLabel')}
              placeholder={t('builder.customSections.contentPlaceholder', {
                name: section.displayName,
              })}
            />
          );

        case 'itemList':
          return (
            <GenericItemForm
              extraActions={importButton(section)}
              items={customSection?.items || []}
              onChange={(items) => updateCustomSection({ items })}
              itemLabel={t('builder.customSections.entryLabel')}
              addLabel={t('builder.customSections.addEntryLabel')}
            />
          );

        case 'stringList':
          return (
            <GenericListForm
              items={customSection?.strings || []}
              onChange={(strings) => updateCustomSection({ strings })}
              label={t('builder.customSections.itemsLabel')}
              placeholder={t('builder.customSections.itemsPlaceholder')}
            />
          );

        default:
          return (
            <div className="text-steel-grey">
              {t('builder.customSections.unknownSectionType', { type: section.sectionType })}
            </div>
          );
      }
    };

    return (
      <SectionHeader
        section={section}
        onRename={(name) => handleRename(section.id, name)}
        onDelete={() => handleDelete(section.id)}
        onToggleVisibility={() => handleToggleVisibility(section.id)}
        onIconChange={(icon) => handleIconChange(section.id, icon)}
        canDelete={true}
        defaultExpanded={focused}
      >
        {customSection?.sectionType !== 'itemList' && importRow(section)}
        {renderTranslateBar(section)}
        {renderContent()}
      </SectionHeader>
    );
  };

  return (
    <div className="space-y-4 pb-16">
      {visibleSections.map((section) => {
        const sectionContent = section.isDefault
          ? renderDefaultSection(section)
          : renderCustomSection(section);

        return <div key={section.id}>{sectionContent}</div>;
      })}
    </div>
  );
};
