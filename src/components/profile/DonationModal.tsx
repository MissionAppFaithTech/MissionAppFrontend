'use client';

import { useEffect, useState } from 'react';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import RefreshIcon from '@mui/icons-material/Refresh';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import ExampleDataBadge from '@/components/common/ExampleDataBadge';
import LiveStatus from '@/components/common/LiveStatus';
import PillButton from '@/components/common/PillButton';
import { holderDocumentLabel } from '@/services/donation.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import type { FinancialConfigData } from '@/types/profile';

type DonationModalProps = {
  open: boolean;
  onClose: () => void;
  missionaryName?: string;
  /** Username do missionário para busca sob demanda (`no-store`) via BFF público. */
  username?: string;
  isOwnProfile?: boolean;
  financialConfig?: FinancialConfigData;
};

type RemoteLoadState =
  | { key: string; status: 'ready'; config: FinancialConfigData }
  | { key: string; status: 'error'; message: string };

const EXAMPLE_PIX_KEY = 'exemplo@missionapp.org';

const pixKeyTypeLabels: Record<string, string> = {
  cpf: 'CPF',
  cnpj: 'CNPJ',
  email: 'E-mail',
  phone: 'Telefone',
  random: 'Chave Aleatória',
};

const LOAD_ERROR_FALLBACK = 'Não foi possível carregar os dados de doação no momento.';

export default function DonationModal({
  open,
  onClose,
  missionaryName = '',
  username,
  isOwnProfile = false,
  financialConfig,
}: DonationModalProps) {
  const shouldFetchOnDemand = Boolean(open && !financialConfig && username);
  const [remoteState, setRemoteState] = useState<RemoteLoadState | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [activeTab, setActiveTab] = useState<'pix' | 'bank'>('pix');
  // Announced inside the dialog too: content outside an aria-modal dialog (the toast)
  // may be hidden from screen readers while it is open (WCAG 4.1.3).
  const [copyStatus, setCopyStatus] = useState('');
  const notify = useFeedbackStore((s) => s.notify);

  const fetchKey = username ? `${username}:${reloadNonce}` : '';

  useEffect(() => {
    if (!shouldFetchOnDemand || !username) {
      return;
    }

    const controller = new AbortController();

    fetch(`/api/public/missionaries/${encodeURIComponent(username)}/donation`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
          data?: { donation?: FinancialConfigData };
        } | null;

        if (!response.ok || !body?.data?.donation) {
          throw new Error(body?.message || LOAD_ERROR_FALLBACK);
        }

        setRemoteState({
          key: fetchKey,
          status: 'ready',
          config: body.data.donation,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error && error.message ? error.message : LOAD_ERROR_FALLBACK;
        setRemoteState({ key: fetchKey, status: 'error', message });
      });

    return () => controller.abort();
  }, [shouldFetchOnDemand, username, fetchKey]);

  const currentRemote = remoteState?.key === fetchKey ? remoteState : null;

  // Only show clearly-labelled example data when neither financialConfig nor username is provided.
  const isExampleData = !financialConfig && !username;
  const resolvedConfig =
    financialConfig ?? (currentRemote?.status === 'ready' ? currentRemote.config : undefined);

  const isLoading = shouldFetchOnDemand && currentRemote === null;
  const loadError =
    shouldFetchOnDemand && currentRemote?.status === 'error' ? currentRemote.message : null;

  const hasPix = resolvedConfig
    ? Boolean(resolvedConfig.pix?.enabled && resolvedConfig.pix?.key)
    : isExampleData;
  const hasBank = resolvedConfig
    ? Boolean(
        resolvedConfig.bankTransfer?.enabled &&
        resolvedConfig.bankTransfer?.bankName &&
        resolvedConfig.bankTransfer?.account
      )
    : isExampleData;

  const effectiveTab: 'pix' | 'bank' =
    activeTab === 'pix' && !hasPix && hasBank
      ? 'bank'
      : activeTab === 'bank' && !hasBank && hasPix
        ? 'pix'
        : activeTab;

  const supporterMessage = (resolvedConfig?.supporterMessage ?? '').trim();

  const pixKey = resolvedConfig ? resolvedConfig.pix?.key || '' : EXAMPLE_PIX_KEY;
  const pixKeyType = resolvedConfig?.pix?.keyType || 'email';

  const bankData = resolvedConfig?.bankTransfer
    ? {
        banco: resolvedConfig.bankTransfer.bankNumber
          ? `${resolvedConfig.bankTransfer.bankNumber} - ${resolvedConfig.bankTransfer.bankName}`
          : resolvedConfig.bankTransfer.bankName,
        agencia: resolvedConfig.bankTransfer.agency,
        conta: resolvedConfig.bankTransfer.account,
        tipo:
          resolvedConfig.bankTransfer.accountType === 'corrente'
            ? 'Conta Corrente'
            : resolvedConfig.bankTransfer.accountType === 'poupanca'
              ? 'Conta Poupança'
              : 'Conta de Pagamento',
        titular: resolvedConfig.bankTransfer.holderName || missionaryName,
        documento: resolvedConfig.bankTransfer.holderDocument,
      }
    : {
        banco: '033 - Banco Santander',
        agencia: '1234',
        conta: '00123456-7',
        tipo: 'Conta Corrente',
        titular: missionaryName,
        documento: '123.456.789-00',
      };

  const docLabel = holderDocumentLabel(bankData.documento);

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      const message = `${label} copiado com sucesso!`;
      setCopyStatus(message);
      notify(message);
    } catch {
      const message = 'Não foi possível copiar. Selecione e copie o texto.';
      setCopyStatus(message);
      notify(message, 'error');
    }
  };

  /** With both methods the sections are tab panels of the "Forma de doação" tabs. */
  const showsTabs = !isLoading && !loadError && hasPix && hasBank;
  const panelProps = (method: 'pix' | 'bank') =>
    showsTabs
      ? {
          role: 'tabpanel',
          id: `donation-panel-${method}`,
          'aria-labelledby': `donation-tab-${method}`,
        }
      : {};

  const handleCopyAllBank = () => {
    const fullText = `Dados Bancários de ${missionaryName}:
Banco: ${bankData.banco}
Agência: ${bankData.agencia}
Conta: ${bankData.conta} (${bankData.tipo})
Titular: ${bankData.titular}
${docLabel}: ${bankData.documento}`;

    void handleCopy(fullText, 'Dados bancários completos');
  };

  const bankCopyRows = [
    { label: 'Banco', display: bankData.banco, copyValue: bankData.banco },
    { label: 'Agência', display: bankData.agencia, copyValue: bankData.agencia },
    { label: 'Conta', display: `${bankData.conta} (${bankData.tipo})`, copyValue: bankData.conta },
    { label: 'Titular', display: bankData.titular, copyValue: bankData.titular },
    { label: docLabel, display: bankData.documento, copyValue: bankData.documento },
  ];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      aria-labelledby="donation-modal-title"
      aria-describedby="donation-modal-subtitle"
      slotProps={{
        paper: {
          sx: {
            borderRadius: { xs: 2.5, sm: 3 },
            p: { xs: 1, sm: 1.5 },
            m: { xs: 1.5, sm: 2 },
            width: { xs: 'calc(100% - 24px)', sm: 'auto' },
            boxShadow: 'var(--app-shadow-overlay)',
          },
        },
      }}
    >
      <DialogTitle
        component="div"
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pb: 1,
          pt: 1.5,
          px: 2,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            id="donation-modal-title"
            variant="h6"
            component="h2"
            sx={{ fontWeight: 700, color: 'primary.main' }}
          >
            Ofertar na Missão
          </Typography>
          <Typography
            id="donation-modal-subtitle"
            variant="caption"
            sx={{ color: 'text.secondary' }}
          >
            Apoie o ministério de {missionaryName}
          </Typography>
          {isExampleData ? <ExampleDataBadge subject="dados de doação" sx={{ mt: 0.75 }} /> : null}
        </Box>
        <IconButton
          aria-label="Fechar modal de doação"
          onClick={onClose}
          size="small"
          sx={{
            // 44px touch target (WCAG 2.5.5).
            minWidth: 44,
            minHeight: 44,
            color: 'text.secondary',
            '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.05)' },
          }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ px: 2, pb: 2, pt: 1 }}>
        <LiveStatus message={copyStatus} />
        <Stack spacing={2}>
          {isOwnProfile && (
            <Alert severity="info" sx={{ borderRadius: 2, fontSize: '0.8125rem' }}>
              Você está visualizando a experiência de oferta exatamente como seus apoiadores verão.
            </Alert>
          )}

          {isLoading ? (
            <Stack spacing={1.5} aria-busy="true" aria-label="Carregando dados de doação">
              <Skeleton variant="rounded" height={72} />
              <Skeleton variant="rounded" height={44} />
              <Skeleton variant="rounded" height={64} />
            </Stack>
          ) : loadError ? (
            <Stack spacing={1.5}>
              <Alert severity="error" role="alert" sx={{ borderRadius: 2 }}>
                {loadError}
              </Alert>
              <PillButton
                type="button"
                tone="primarySoftOutline"
                size="medium"
                onClick={() => setReloadNonce((n) => n + 1)}
                sx={{
                  width: { xs: '100%', sm: 'auto' },
                  alignSelf: { sm: 'flex-start' },
                  minHeight: 44,
                }}
              >
                <RefreshIcon sx={{ fontSize: 18, mr: 0.75 }} />
                Tentar novamente
              </PillButton>
            </Stack>
          ) : (
            <>
              {supporterMessage.length > 0 && (
                <Box
                  sx={{
                    bgcolor: 'rgba(13, 43, 92, 0.04)',
                    borderRadius: 2,
                    p: 2,
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Typography
                    component="h3"
                    variant="subtitle2"
                    sx={{ fontWeight: 700, color: 'primary.main', mb: 0.5 }}
                  >
                    Mensagem aos Apoiadores:
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{ color: 'text.secondary', fontStyle: 'italic', wordBreak: 'break-word' }}
                  >
                    &ldquo;{supporterMessage}&rdquo;
                  </Typography>
                </Box>
              )}

              {/* Quando não há métodos ativos */}
              {!hasPix && !hasBank && (
                <Alert severity="warning" sx={{ borderRadius: 2 }}>
                  O missionário ainda não concluiu a configuração de métodos de doação.
                </Alert>
              )}

              {/* Alternância de Métodos: Se ambos ativos, mostra Tabs */}
              {showsTabs && (
                <Tabs
                  value={effectiveTab}
                  onChange={(_, val) => setActiveTab(val)}
                  aria-label="Forma de doação"
                  variant="fullWidth"
                  sx={{
                    minHeight: 44,
                    bgcolor: 'background.default',
                    borderRadius: 2,
                    p: 0.5,
                    '& .MuiTabs-indicator': {
                      height: '100%',
                      bgcolor: 'accent.main',
                      borderRadius: 1.5,
                      zIndex: 0,
                    },
                    '& .MuiTab-root': {
                      // 44px touch target (WCAG 2.5.5).
                      minHeight: 44,
                      fontWeight: 700,
                      fontSize: '0.875rem',
                      zIndex: 1,
                      color: 'text.secondary',
                      transition: 'color 0.2s ease',
                      '&.Mui-selected': {
                        color: 'brandFill.contrastText',
                      },
                    },
                  }}
                >
                  <Tab
                    value="pix"
                    label="Pix Simples"
                    id="donation-tab-pix"
                    aria-controls="donation-panel-pix"
                    disableRipple
                  />
                  <Tab
                    value="bank"
                    label="Transferência Bancária"
                    id="donation-tab-bank"
                    aria-controls="donation-panel-bank"
                    disableRipple
                  />
                </Tabs>
              )}

              {/* Seção Pix */}
              {(effectiveTab === 'pix' && hasPix) || (!hasBank && hasPix) ? (
                <Stack {...panelProps('pix')} spacing={2} sx={{ pt: 1, alignItems: 'center' }}>
                  <Box sx={{ width: '100%' }}>
                    <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary' }}>
                      Chave Pix ({pixKeyTypeLabels[pixKeyType] || 'E-mail'}):
                    </Typography>
                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      spacing={1}
                      useFlexGap
                      sx={{
                        mt: 0.5,
                        bgcolor: 'background.default',
                        p: 1.25,
                        borderRadius: 2,
                        border: '1px solid',
                        borderColor: 'divider',
                        alignItems: { xs: 'stretch', sm: 'center' },
                        justifyContent: 'space-between',
                      }}
                    >
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: 600,
                          wordBreak: 'break-all',
                          textAlign: { xs: 'center', sm: 'left' },
                          minWidth: 0,
                        }}
                      >
                        {pixKey}
                      </Typography>
                      <PillButton
                        tone="primaryFilled"
                        size="small"
                        onClick={() => handleCopy(pixKey, 'Chave Pix')}
                        sx={{
                          minHeight: 44,
                          px: 2,
                          fontSize: '0.8125rem',
                          flexShrink: 0,
                          width: { xs: '100%', sm: 'auto' },
                        }}
                      >
                        <ContentCopyIcon sx={{ fontSize: 16, mr: 0.5 }} />
                        Copiar chave Pix
                      </PillButton>
                    </Stack>
                  </Box>
                </Stack>
              ) : (effectiveTab === 'bank' && hasBank) || (!hasPix && hasBank) ? (
                <Stack {...panelProps('bank')} spacing={1.5} sx={{ pt: 1 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
                    <AccountBalanceIcon aria-hidden sx={{ color: 'primary.main', fontSize: 20 }} />
                    <Typography component="h3" variant="subtitle2" sx={{ fontWeight: 700 }}>
                      Dados da Conta para Transferência:
                    </Typography>
                  </Stack>

                  <Box
                    sx={{
                      bgcolor: 'background.default',
                      p: { xs: 1.5, sm: 2 },
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    <Stack spacing={0.75} divider={<Divider flexItem />}>
                      {bankCopyRows.map((row) => (
                        <Stack
                          key={row.label}
                          direction="row"
                          spacing={1}
                          useFlexGap
                          sx={{
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            minWidth: 0,
                          }}
                        >
                          <Typography variant="body2" sx={{ minWidth: 0, wordBreak: 'break-word' }}>
                            <strong>{row.label}:</strong> {row.display}
                          </Typography>
                          <IconButton
                            aria-label={`Copiar ${row.label}`}
                            size="small"
                            onClick={() => handleCopy(row.copyValue, row.label)}
                            sx={{
                              minWidth: 44,
                              minHeight: 44,
                              flexShrink: 0,
                              color: 'primary.main',
                            }}
                          >
                            <ContentCopyIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      ))}
                    </Stack>
                  </Box>

                  <Box sx={{ pt: 1 }}>
                    <PillButton
                      tone="primaryFilled"
                      size="medium"
                      onClick={handleCopyAllBank}
                      sx={{ width: '100%', minHeight: 44, fontSize: '0.875rem' }}
                    >
                      <ContentCopyIcon sx={{ fontSize: 16, mr: 0.75 }} />
                      Copiar todos os dados bancários
                    </PillButton>
                  </Box>
                </Stack>
              ) : null}
            </>
          )}

          <Divider />

          <Typography
            variant="caption"
            sx={{ color: 'text.secondary', textAlign: 'center', display: 'block' }}
          >
            O pagamento ocorre de forma segura e direta fora do app, pelo seu aplicativo bancário.
          </Typography>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
