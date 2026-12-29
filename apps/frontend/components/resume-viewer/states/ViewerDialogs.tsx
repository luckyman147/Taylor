'use client';

import React from 'react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EnrichmentModal } from '@/components/enrichment/enrichment-modal';
import { CompanyApprovalDialog } from '@/components/contacts/company-approval-dialog';

interface ViewerDialogsProps {
  resumeId: string;
  isMasterResume: boolean;
  t: (key: string) => string;
  showDeleteDialog: boolean;
  setShowDeleteDialog: (open: boolean) => void;
  showDeleteSuccessDialog: boolean;
  setShowDeleteSuccessDialog: (open: boolean) => void;
  showDownloadSuccessDialog: boolean;
  setShowDownloadSuccessDialog: (open: boolean) => void;
  deleteError: string | null;
  setDeleteError: (err: string | null) => void;
  showEnrichmentModal: boolean;
  setShowEnrichmentModal: (open: boolean) => void;
  companyInfo: { name: string; website: string; industry: string };
  showCompanyApproval: boolean;
  setShowCompanyApproval: (open: boolean) => void;
  onDeleteConfirm: () => void;
  onDeleteSuccessConfirm: () => void;
  onEnrichmentComplete: () => void;
}

/** Delete, download, enrichment, and company approval dialogs for the Resume Detail viewer. */
export function ViewerDialogs(props: ViewerDialogsProps): React.ReactElement {
  const { t, resumeId, isMasterResume, companyInfo } = props;
  return (
    <>
      <ConfirmDialog
        open={props.showDeleteDialog}
        onOpenChange={props.setShowDeleteDialog}
        title={
          isMasterResume ? t('confirmations.deleteMasterResumeTitle') : t('dashboard.deleteResume')
        }
        description={
          isMasterResume
            ? t('confirmations.deleteMasterResumeDescription')
            : t('confirmations.deleteResumeFromSystemDescription')
        }
        confirmLabel={t('confirmations.deleteResumeConfirmLabel')}
        cancelLabel={t('confirmations.keepResumeCancelLabel')}
        onConfirm={props.onDeleteConfirm}
        variant="danger"
      />
      <ConfirmDialog
        open={props.showDeleteSuccessDialog}
        onOpenChange={props.setShowDeleteSuccessDialog}
        title={t('resumeViewer.deletedTitle')}
        description={
          isMasterResume
            ? t('resumeViewer.deletedDescriptionMaster')
            : t('resumeViewer.deletedDescriptionRegular')
        }
        confirmLabel={t('resumeViewer.returnToDashboard')}
        onConfirm={props.onDeleteSuccessConfirm}
        variant="success"
        showCancelButton={false}
      />
      {props.deleteError && (
        <ConfirmDialog
          open={Boolean(props.deleteError)}
          onOpenChange={() => props.setDeleteError(null)}
          title={t('resumeViewer.deleteFailedTitle')}
          description={props.deleteError}
          confirmLabel={t('common.ok')}
          onConfirm={() => props.setDeleteError(null)}
          variant="danger"
          showCancelButton={false}
        />
      )}
      <ConfirmDialog
        open={props.showDownloadSuccessDialog}
        onOpenChange={props.setShowDownloadSuccessDialog}
        title={t('common.success')}
        description={t('builder.alerts.downloadSuccess')}
        confirmLabel={t('common.ok')}
        onConfirm={() => props.setShowDownloadSuccessDialog(false)}
        variant="success"
        showCancelButton={false}
      />
      {isMasterResume && (
        <EnrichmentModal
          resumeId={resumeId}
          isOpen={props.showEnrichmentModal}
          onClose={() => props.setShowEnrichmentModal(false)}
          onComplete={props.onEnrichmentComplete}
        />
      )}
      {companyInfo.name && (
        <CompanyApprovalDialog
          open={props.showCompanyApproval}
          onOpenChange={(open) => {
            if (!open) localStorage.setItem(`company_approval_dismissed_${resumeId}`, 'true');
            props.setShowCompanyApproval(open);
          }}
          company={companyInfo.name}
          website={companyInfo.website}
          industry={companyInfo.industry}
          onAdded={() => localStorage.removeItem(`company_approval_dismissed_${resumeId}`)}
        />
      )}
    </>
  );
}
