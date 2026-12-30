'use client';

import { useRef, useState } from 'react';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import HowToRegOutlinedIcon from '@mui/icons-material/HowToRegOutlined';
import PersonIcon from '@mui/icons-material/Person';
import EmptyState from '@/components/common/EmptyState';
import PillButton from '@/components/common/PillButton';
import ApproveRegistrationDialog from '@/forms/admin/ApproveRegistrationDialog';
import { registrationDate } from '@/lib/admin/registrationDate';
import type { PendingMissionary } from '@/schemas/admin.schema';
import {
  useApproveMissionary,
  usePendingMissionaries,
} from '@/services/queries/pendingMissionaries';
import { useFeedbackStore } from '@/stores/feedbackStore';
import AdminPageHeading from './AdminPageHeading';

function PendingItem({
  missionary,
  onApprove,
}: {
  missionary: PendingMissionary;
  onApprove: () => void;
}) {
  const { fullName, username, agency, createdAt } = missionary;
  return (
    <Paper component="li" variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        useFlexGap
        sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
      >
        <Stack direction="row" spacing={1.5} useFlexGap sx={{ alignItems: 'center', minWidth: 0 }}>
          <Avatar sx={{ bgcolor: 'avatar.main', color: 'avatar.contrastText' }}>
            <PersonIcon aria-hidden />
          </Avatar>
          <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <Typography component="h3" variant="body1" sx={{ fontWeight: 700 }}>
              {fullName}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              @{username} · {agency.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Cadastro em <time dateTime={createdAt}>{registrationDate(createdAt)}</time>
            </Typography>
          </Box>
        </Stack>
        <PillButton
          tone="primaryFilled"
          aria-label={`Aprovar cadastro de ${fullName}`}
          onClick={onApprove}
          sx={{ minHeight: 44, flexShrink: 0, width: { xs: '100%', sm: 'auto' } }}
        >
          Aprovar cadastro
        </PillButton>
      </Stack>
    </Paper>
  );
}

function PendingList({ onApprove }: { onApprove: (missionary: PendingMissionary) => void }) {
  const list = usePendingMissionaries();
  if (list.isPending) {
    return (
      <Stack role="status" direction="row" spacing={1.5} sx={{ alignItems: 'center', py: 2 }}>
        <CircularProgress size={20} aria-hidden />
        <Typography>Carregando cadastros…</Typography>
      </Stack>
    );
  }
  if (list.isError) {
    return (
      <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
        <Typography role="alert">{list.error.message}</Typography>
        <PillButton
          tone="primarySoftOutline"
          loading={list.isFetching}
          onClick={() => void list.refetch()}
          sx={{ minHeight: 44 }}
        >
          Tentar novamente
        </PillButton>
      </Stack>
    );
  }

  const waiting = list.data.pages.flatMap((page) => page.data.missionaries);
  if (waiting.length === 0) {
    return (
      <EmptyState
        icon={HowToRegOutlinedIcon}
        title="Nenhum cadastro aguarda aprovação"
        description="Quando alguém se cadastrar como missionário, aparecerá aqui."
      />
    );
  }
  return (
    <Stack spacing={2} useFlexGap>
      <Stack component="ul" spacing={2} useFlexGap sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {waiting.map((missionary) => (
          <PendingItem
            key={missionary.id}
            missionary={missionary}
            onApprove={() => onApprove(missionary)}
          />
        ))}
      </Stack>
      {list.hasNextPage ? (
        <PillButton
          tone="primarySoftOutline"
          loading={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          sx={{ alignSelf: 'center', minHeight: 44, width: { xs: '100%', sm: 'auto' } }}
        >
          Carregar mais
        </PillButton>
      ) : null}
    </Stack>
  );
}

/** Missionaries who signed up and wait: the administrator approves them one by one. */
export default function AdminRegistrations() {
  const notify = useFeedbackStore((s) => s.notify);
  const approval = useApproveMissionary();
  const heading = useRef<HTMLHeadingElement>(null);
  const approved = useRef(false);
  const [chosen, setChosen] = useState<PendingMissionary | null>(null);
  const [open, setOpen] = useState(false);

  const approve = async ({ id, fullName }: PendingMissionary, currentPassword: string) => {
    await approval.mutateAsync({ missionaryId: id, currentPassword });
    approved.current = true;
    notify(`Cadastro aprovado. Avisaremos ${fullName} por e-mail.`);
  };

  return (
    <>
      <AdminPageHeading />
      <Paper
        component="section"
        aria-labelledby="registrations-title"
        variant="outlined"
        sx={{ borderRadius: 3, p: { xs: 2, md: 2.5 } }}
      >
        <Typography
          ref={heading}
          id="registrations-title"
          component="h2"
          variant="h6"
          tabIndex={-1}
          sx={{ fontWeight: 700, mb: 2.5, outline: 'none' }}
        >
          Cadastros pendentes
        </Typography>
        <PendingList
          onApprove={(missionary) => {
            approved.current = false;
            setChosen(missionary);
            setOpen(true);
          }}
        />
      </Paper>
      {chosen ? (
        <ApproveRegistrationDialog
          open={open}
          missionary={chosen}
          onApprove={(currentPassword) => approve(chosen, currentPassword)}
          onClose={() => setOpen(false)}
          onExited={() => {
            setChosen(null);
            // The button that opened the dialog left with the approved registration.
            if (approved.current) heading.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}
