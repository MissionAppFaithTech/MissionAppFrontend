'use client';

import { useState } from 'react';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import { useFeedbackStore } from '@/stores/feedbackStore';
import type { FinancialConfigData } from '@/types/profile';
import ExampleDataBadge from '@/components/common/ExampleDataBadge';
import LiveStatus from '@/components/common/LiveStatus';
import PillButton from '@/components/common/PillButton';

type DonationModalProps = {
  open: boolean;
  onClose: () => void;
  missionaryName?: string;
  isOwnProfile?: boolean;
  financialConfig?: FinancialConfigData;
};

const EXAMPLE_PIX_KEY = 'exemplo@missionapp.org';

const pixKeyTypeLabels: Record<string, string> = {
  cpf: 'CPF',
  cnpj: 'CNPJ',
  email: 'E-mail',
  phone: 'Telefone',
  random: 'Chave Aleatória',
};

export default function DonationModal({
  open,
  onClose,
  missionaryName = '',
  isOwnProfile = false,
  financialConfig,
}: DonationModalProps) {
  // No financial data from the backend yet: show labelled example data instead.
  const isExampleData = !financialConfig;
  const hasPix = financialConfig
    ? Boolean(financialConfig.pix?.enabled && financialConfig.pix?.key)
    : true;
  const hasBank = financialConfig
    ? Boolean(
        financialConfig.bankTransfer?.enabled &&
        financialConfig.bankTransfer?.bankName &&
        financialConfig.bankTransfer?.account
      )
    : true;

  const defaultTab = hasPix ? 'pix' : hasBank ? 'bank' : 'pix';
  const [activeTab, setActiveTab] = useState<'pix' | 'bank'>(defaultTab);
  const notify = useFeedbackStore((s) => s.notify);

  const supporterMessage = financialConfig?.supporterMessage || '';

  const pixKey = financialConfig ? financialConfig.pix?.key || '' : EXAMPLE_PIX_KEY;
  const pixKeyType = financialConfig?.pix?.keyType || 'email';

  const bankData = financialConfig?.bankTransfer
    ? {
        banco: financialConfig.bankTransfer.bankNumber
          ? `${financialConfig.bankTransfer.bankNumber} - ${financialConfig.bankTransfer.bankName}`
          : financialConfig.bankTransfer.bankName,
        agencia: financialConfig.bankTransfer.agency,
        conta: financialConfig.bankTransfer.account,
        tipo:
          financialConfig.bankTransfer.accountType === 'corrente'
            ? 'Conta Corrente'
            : financialConfig.bankTransfer.accountType === 'poupanca'
              ? 'Conta Poupança'
              : 'Conta de Pagamento',
        titular: financialConfig.bankTransfer.holderName || missionaryName,
        documento: financialConfig.bankTransfer.holderDocument,
      }
    : {
        banco: '033 - Banco Santander',
        agencia: '1234',
        conta: '00123456-7',
        tipo: 'Conta Corrente',
        titular: missionaryName,
        documento: '123.456.789-00',
      };

  // Announced inside the dialog too: content outside an aria-modal dialog (the toast)
  // may be hidden from screen readers while it is open (WCAG 4.1.3).
  const [copyStatus, setCopyStatus] = useState('');

  const handleCopy = async (text: string, label: string) => {
    if (typeof window === 'undefined') return;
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
  const showsTabs = hasPix && hasBank;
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
CPF/CNPJ: ${bankData.documento}`;

    void handleCopy(fullText, 'Dados bancários completos');
  };

  return (
    <>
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
          <Box>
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
            {isExampleData ? (
              <ExampleDataBadge subject="dados de doação" sx={{ mt: 0.75 }} />
            ) : null}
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
                Você está visualizando a experiência de oferta exatamente como seus apoiadores
                verão.
              </Alert>
            )}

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
              <Typography variant="body2" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
                &ldquo;{supporterMessage}&rdquo;
              </Typography>
            </Box>

            {/* Quando não há métodos ativos */}
            {!hasPix && !hasBank && (
              <Alert severity="warning" sx={{ borderRadius: 2 }}>
                O missionário ainda não concluiu a configuração de métodos de doação.
              </Alert>
            )}

            {/* Alternância de Métodos: Se ambos ativos, mostra Tabs */}
            {showsTabs && (
              <Tabs
                value={activeTab}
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
            {(activeTab === 'pix' && hasPix) || (!hasBank && hasPix) ? (
              <Stack {...panelProps('pix')} spacing={2} sx={{ pt: 1, alignItems: 'center' }}>
                <Box sx={{ width: '100%' }}>
                  <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary' }}>
                    Chave Pix ({pixKeyTypeLabels[pixKeyType] || 'E-mail'}):
                  </Typography>
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={1}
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
            ) : (activeTab === 'bank' && hasBank) || (!hasPix && hasBank) ? (
              <Stack {...panelProps('bank')} spacing={1.5} sx={{ pt: 1 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
                  <AccountBalanceIcon sx={{ color: 'primary.main', fontSize: 20 }} />
                  <Typography component="h3" variant="subtitle2" sx={{ fontWeight: 700 }}>
                    Dados da Conta para Transferência:
                  </Typography>
                </Stack>

                <Box
                  sx={{
                    bgcolor: 'background.default',
                    p: 2,
                    borderRadius: 2,
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Stack spacing={1}>
                    <Typography variant="body2">
                      <strong>Banco:</strong> {bankData.banco}
                    </Typography>
                    <Typography variant="body2">
                      <strong>Agência:</strong> {bankData.agencia}
                    </Typography>
                    <Typography variant="body2">
                      <strong>Conta:</strong> {bankData.conta} ({bankData.tipo})
                    </Typography>
                    <Typography variant="body2">
                      <strong>Titular:</strong> {bankData.titular}
                    </Typography>
                    <Typography variant="body2">
                      <strong>CPF:</strong> {bankData.documento}
                    </Typography>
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
    </>
  );
}
