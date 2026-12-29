'use client';

import { useState, type SyntheticEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloseIcon from '@mui/icons-material/Close';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PixIcon from '@mui/icons-material/Pix';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import SecurityOutlinedIcon from '@mui/icons-material/SecurityOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { updateDonationSettingsAction } from '@/app/actions/donation';
import { tryAction } from '@/lib/api/callAction';
import PasswordField from '@/components/common/PasswordField';
import PillButton from '@/components/common/PillButton';
import RetryWaitStatus from '@/components/common/RetryWaitStatus';
import { useRetryWait } from '@/hooks/useRetryWait';
import StyledTextArea from '@/components/common/StyledTextArea';
import SiteForm from '@/components/common/SiteForm';
import DonationModal from '@/components/profile/DonationModal';
import { useOwnerProfile } from '@/components/profile/OwnerProfileProvider';
import { callSealedAction } from '@/lib/crypto/sealedClient';
import { muiInput } from '@/lib/formValidation';
import {
  financialSettingsSchema,
  type FinancialSettingsFormData,
} from '@/schemas/financial.schema';
import {
  EMPTY_FINANCIAL_CONFIG,
  hasDonationMethodChanged,
  isBankTransferConfigured,
  isPixConfigured,
  maskHolderDocument,
  toUpdateDonationSettingsPayload,
} from '@/services/donation.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { FORM_ACTION_BUTTON_SX } from '@/theme/theme';
import type { BankAccountType, FinancialConfigData, PixKeyType } from '@/types/profile';

type FinancialSettingsFormProps = {
  initialData?: FinancialConfigData;
  /** Version of `initialData`; saving sends it back (backend ADR-0048). */
  revision?: number;
  /** Why the form was loaded again; takes the focus when it opens. */
  notice?: string | null;
  /** The data changed elsewhere and nothing was saved: load it again. */
  onStale?: (message: string) => void;
  missionaryName?: string;
  onSave?: (data: FinancialConfigData) => void;
};

const FORM_FIELDS = new Set<keyof FinancialSettingsFormData>([
  'supporterMessage',
  'pixEnabled',
  'pixKey',
  'pixKeyType',
  'bankEnabled',
  'bankName',
  'bankNumber',
  'agency',
  'account',
  'accountType',
  'holderName',
  'holderDocument',
]);

const STALE_CODE = 'E_DONATION_SETTINGS_STALE';

const focusOnMount = (element: HTMLElement | null) => element?.focus();

export default function FinancialSettingsForm({
  initialData,
  revision = 0,
  notice,
  onStale,
  missionaryName,
  onSave,
}: FinancialSettingsFormProps) {
  const router = useRouter();
  const ownerProfile = useOwnerProfile();
  const resolvedMissionaryName = missionaryName ?? ownerProfile.displayName ?? '';
  const source = initialData ?? EMPTY_FINANCIAL_CONFIG;

  const [savedConfig, setSavedConfig] = useState<FinancialConfigData>(source);
  const [savedRevision, setSavedRevision] = useState(revision);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Estado do diálogo de confirmação de senha (exigido ao alterar PIX ou conta bancária)
  const [pendingSubmit, setPendingSubmit] = useState<FinancialSettingsFormData | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>(undefined);
  const [passwordResetKey, setPasswordResetKey] = useState(0);

  const notify = useFeedbackStore((s) => s.notify);

  const {
    register,
    handleSubmit,
    control,
    watch,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<FinancialSettingsFormData>({
    resolver: zodResolver(financialSettingsSchema),
    mode: 'onTouched',
    defaultValues: {
      supporterMessage: source.supporterMessage,
      pixEnabled: source.pix.enabled,
      pixKey: source.pix.key,
      pixKeyType: source.pix.keyType,
      bankEnabled: source.bankTransfer.enabled,
      bankName: source.bankTransfer.bankName,
      bankNumber: source.bankTransfer.bankNumber || '',
      agency: source.bankTransfer.agency,
      account: source.bankTransfer.account,
      accountType: source.bankTransfer.accountType,
      holderName: source.bankTransfer.holderName,
      holderDocument: source.bankTransfer.holderDocument,
    },
  });

  const [
    supporterMessage,
    pixEnabled,
    pixKey,
    pixKeyType,
    bankEnabled,
    bankName,
    bankNumber,
    agency,
    account,
    accountType,
    holderName,
    holderDocument,
  ] = watch([
    'supporterMessage',
    'pixEnabled',
    'pixKey',
    'pixKeyType',
    'bankEnabled',
    'bankName',
    'bankNumber',
    'agency',
    'account',
    'accountType',
    'holderName',
    'holderDocument',
  ]);

  const isPixComplete = isPixConfigured({ enabled: pixEnabled, key: pixKey });
  const isBankComplete = isBankTransferConfigured({
    enabled: bankEnabled,
    bankName,
    bankNumber,
    agency,
    account,
    holderName,
    holderDocument,
  });

  const isGloballyActive = isPixComplete || isBankComplete;

  // Prévia espelha o mascaramento público aplicado pelo backend ao CPF/CNPJ do titular
  const previewFinancialConfig: FinancialConfigData = {
    supporterMessage,
    pix: {
      enabled: pixEnabled,
      key: pixKey,
      keyType: pixKeyType as PixKeyType,
    },
    bankTransfer: {
      enabled: bankEnabled,
      bankName,
      bankNumber: bankNumber || '',
      agency,
      account,
      accountType: accountType as BankAccountType,
      holderName,
      holderDocument: maskHolderDocument(holderDocument),
    },
  };

  const wait = useRetryWait(() => setFormError(null));

  /** The password never outlives an attempt, right or wrong. */
  const clearPassword = () => {
    setCurrentPassword('');
    setPasswordResetKey((k) => k + 1);
  };

  const leavePasswordDialog = () => {
    setPendingSubmit(null);
    setPasswordError(undefined);
    clearPassword();
  };

  const closePasswordDialog = () => {
    if (!saving) leavePasswordDialog();
  };

  const executeSave = async (data: FinancialSettingsFormData, password?: string) => {
    setFormError(null);
    setPasswordError(undefined);
    setSaving(true);

    try {
      const payload = toUpdateDonationSettingsPayload(data, {
        initial: savedConfig,
        currentPassword: password,
      });

      const hasConfidentialChanges =
        payload.currentPassword !== undefined ||
        payload.pix !== undefined ||
        payload.bankTransfer !== undefined;

      const publicFields = {
        revision: savedRevision,
        ...(payload.donationMessage !== undefined
          ? { donationMessage: payload.donationMessage }
          : {}),
      };

      const result = hasConfidentialChanges
        ? await tryAction((contextId) =>
            callSealedAction({
              purpose: 'missionary.donation_settings.update',
              publicFields,
              confidential: {
                ...(payload.currentPassword !== undefined
                  ? { currentPassword: payload.currentPassword }
                  : {}),
                ...(payload.pix !== undefined ? { pix: payload.pix } : {}),
                ...(payload.bankTransfer !== undefined
                  ? { bankTransfer: payload.bankTransfer }
                  : {}),
              },
              action: (input) => updateDonationSettingsAction(contextId, input),
            })
          )
        : await tryAction((contextId) => updateDonationSettingsAction(contextId, publicFields));
      if (!result.ok) {
        wait.start(result);
        if (result.fieldErrors?.currentPassword) {
          clearPassword();
          setPasswordError(result.fieldErrors.currentPassword);
          setPendingSubmit(data);
          return;
        }
        leavePasswordDialog();
        if (result.code === STALE_CODE && onStale) {
          onStale(result.message);
          return;
        }

        let focusedFirst = false;
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            if (FORM_FIELDS.has(field as keyof FinancialSettingsFormData)) {
              const typedField = field as keyof FinancialSettingsFormData;
              setError(typedField, { type: 'server', message });
              if (!focusedFirst) {
                setFocus(typedField);
                focusedFirst = true;
              }
            }
          }
        }

        if (!focusedFirst) {
          setFormError(result.message);
          notify(result.message, 'error');
        }
        return;
      }

      // Em modo Zero-Trust BFF a resposta do backend redige os segredos financeiros;
      // preserva no estado local os valores recém-salvos e validados pelo servidor.
      const nextSavedFinancial: FinancialConfigData = {
        supporterMessage: data.supporterMessage.trim(),
        pix: data.pixEnabled
          ? {
              enabled: true,
              keyType: data.pixKeyType as PixKeyType,
              key: data.pixKey.trim(),
            }
          : { enabled: false, keyType: 'email', key: '' },
        bankTransfer: data.bankEnabled
          ? {
              enabled: true,
              bankName: data.bankName.trim(),
              bankNumber: data.bankNumber.trim(),
              agency: data.agency.trim(),
              account: data.account.trim(),
              accountType: data.accountType as BankAccountType,
              holderName: data.holderName.trim(),
              holderDocument: data.holderDocument.trim(),
            }
          : {
              enabled: false,
              bankName: '',
              bankNumber: '',
              agency: '',
              account: '',
              accountType: 'corrente',
              holderName: '',
              holderDocument: '',
            },
      };

      setSavedConfig(nextSavedFinancial);
      setSavedRevision(result.data.revision);
      leavePasswordDialog();

      onSave?.(nextSavedFinancial);
      notify('Configurações financeiras salvas com sucesso!');
      router.refresh();
    } catch {
      leavePasswordDialog();
      const message = 'Não foi possível salvar suas configurações financeiras. Tente novamente.';
      setFormError(message);
      notify(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const onSubmit = (data: FinancialSettingsFormData) => {
    setFormError(null);
    const methodsChanged = hasDonationMethodChanged(savedConfig, data);
    if (methodsChanged) {
      setPendingSubmit(data);
      setPasswordError(undefined);
      return;
    }

    void executeSave(data);
  };

  const handleConfirmPasswordSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!pendingSubmit) return;

    if (!currentPassword.trim()) {
      setPasswordError('Informe sua senha atual para confirmar a alteração.');
      return;
    }

    void executeSave(pendingSubmit, currentPassword);
  };

  return (
    <>
      <Card
        component="section"
        elevation={0}
        sx={{
          borderRadius: { xs: 2, sm: 3 },
          border: '1px solid',
          borderColor: 'divider',
          boxShadow: 'var(--app-shadow-sm)',
          bgcolor: 'background.paper',
        }}
      >
        <CardContent
          sx={{
            p: { xs: 2, sm: 3, md: 4 },
            '&:last-child': { pb: { xs: 2, sm: 3, md: 4 } },
          }}
        >
          <Box
            component={SiteForm}
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            aria-busy={saving || undefined}
          >
            <Stack spacing={{ xs: 3, sm: 3.5 }}>
              {/* Header com Status Geral e Ações */}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  justifyContent: 'space-between',
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  gap: 2,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Stack
                    direction="row"
                    spacing={1.5}
                    useFlexGap
                    sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 0.5 }}
                  >
                    <Typography
                      variant="h5"
                      component="h1"
                      color="primary.main"
                      sx={{ fontWeight: 700 }}
                    >
                      Configurações Financeiras
                    </Typography>
                    <Chip
                      icon={isGloballyActive ? <CheckCircleIcon /> : <WarningAmberIcon />}
                      label={isGloballyActive ? 'Status: Ativo' : 'Status: Pendente'}
                      color={isGloballyActive ? 'success' : 'warning'}
                      size="small"
                      sx={{ fontWeight: 700 }}
                    />
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    Configure os canais de recebimento de ofertas voluntárias e mensagens aos
                    apoiadores.
                  </Typography>
                </Box>

                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1}
                  useFlexGap
                  sx={{
                    alignItems: 'center',
                    width: { xs: '100%', sm: 'auto' },
                  }}
                >
                  <PillButton
                    href="/profile/about"
                    tone="primarySoftOutline"
                    size="medium"
                    aria-label="Voltar para o perfil"
                    sx={{
                      ...FORM_ACTION_BUTTON_SX,
                      flexShrink: 0,
                      width: { xs: '100%', sm: 'auto' },
                    }}
                  >
                    Voltar
                  </PillButton>

                  <PillButton
                    type="button"
                    tone="primarySoftOutline"
                    size="medium"
                    onClick={() => setPreviewOpen(true)}
                    sx={{
                      ...FORM_ACTION_BUTTON_SX,
                      flexShrink: 0,
                      width: { xs: '100%', sm: 'auto' },
                    }}
                  >
                    <VisibilityOutlinedIcon sx={{ fontSize: 18, mr: 0.75 }} />
                    Visualizar Prévia do Apoiador
                  </PillButton>
                </Stack>
              </Box>

              {notice && !formError && (
                <Alert
                  // The skeleton took the focus away; bring it back to what happened (WCAG 2.4.3).
                  ref={focusOnMount}
                  tabIndex={-1}
                  severity="warning"
                  role="alert"
                  sx={{ borderRadius: 2 }}
                >
                  {notice}
                </Alert>
              )}

              {formError && (
                <Alert severity="error" role="alert" sx={{ borderRadius: 2 }}>
                  {formError}
                </Alert>
              )}

              {/* Banner Informativo de Segurança (RF 12.3) */}
              <Alert
                severity="info"
                icon={<SecurityOutlinedIcon fontSize="inherit" />}
                sx={{ borderRadius: 2, fontSize: '0.8125rem', bgcolor: 'rgba(13, 43, 92, 0.05)' }}
              >
                <strong>Ambiente Seguro:</strong> A plataforma MissionApp não intermedia nem
                armazena dados de cartões de crédito ou senhas bancárias. Seus dados bancários e
                chave Pix são armazenados com criptografia forte (NF 1.1), e alterações nos métodos
                de recebimento exigem sua senha atual.
              </Alert>

              {!isGloballyActive && (
                <Alert severity="warning" sx={{ borderRadius: 2, fontSize: '0.8125rem' }}>
                  <strong>Atenção:</strong> Seus métodos de doação ainda constam como pendentes.
                  Para que apoiadores consigam realizar doações no seu perfil, ative e preencha
                  todos os dados obrigatórios de ao menos uma modalidade (Pix ou Transferência
                  Bancária).
                </Alert>
              )}

              <Divider />

              {/* 1. Mensagem aos Apoiadores (RF 12.1.1) */}
              <Box>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
                  <InfoOutlinedIcon sx={{ color: 'primary.main', fontSize: 20 }} />
                  <Typography
                    component="h2"
                    variant="subtitle1"
                    sx={{ fontWeight: 700, color: 'primary.main' }}
                  >
                    Mensagem aos Apoiadores
                  </Typography>
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Esta mensagem de gratidão e prestação de propósito é apresentada aos doadores no
                  momento da oferta.
                </Typography>

                <Controller
                  name="supporterMessage"
                  control={control}
                  render={({ field }) => (
                    <StyledTextArea
                      id="financial-supporter-message"
                      label="Mensagem de Gratidão e Direcionamento"
                      value={field.value}
                      onChange={field.onChange}
                      minRows={3}
                      maxLength={500}
                      placeholder="Ex: Sua contribuição sustenta nossa atuação no campo missionário..."
                      error={Boolean(errors.supporterMessage)}
                      helperText={errors.supporterMessage?.message}
                    />
                  )}
                />

                {/* Prévia dinâmica da mensagem */}
                <Box
                  sx={{
                    mt: 2,
                    p: 2,
                    bgcolor: 'rgba(13, 43, 92, 0.03)',
                    border: '1px dashed',
                    borderColor: 'divider',
                    borderRadius: 2,
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 0.5 }}
                  >
                    Prévia ao vivo no modal de doação:
                  </Typography>
                  <Typography variant="body2" sx={{ fontStyle: 'italic', color: 'text.primary' }}>
                    &ldquo;{supporterMessage || 'Escreva sua mensagem acima...'}&rdquo;
                  </Typography>
                </Box>
              </Box>

              <Divider />

              {/* 2. Configuração do Pix Simples (RF 12.1.2 A) */}
              <Card
                variant="outlined"
                sx={{
                  borderRadius: 2,
                  borderColor: pixEnabled ? 'primary.light' : 'divider',
                  boxShadow: pixEnabled ? 'var(--app-shadow-xs)' : 'none',
                  p: { xs: 2, sm: 2.5 },
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: { xs: 'column', sm: 'row' },
                    justifyContent: 'space-between',
                    alignItems: { xs: 'flex-start', sm: 'center' },
                    gap: 1.5,
                    mb: 2,
                  }}
                >
                  <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
                    <PixIcon aria-hidden sx={{ color: 'primary.main', fontSize: 28 }} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        id="financial-pix-heading"
                        component="h2"
                        variant="subtitle1"
                        sx={{ fontWeight: 700 }}
                      >
                        Doação via Pix Simples
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Transferência instantânea pela chave Pix.
                      </Typography>
                    </Box>
                  </Stack>

                  <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center' }}>
                    <Chip
                      size="small"
                      icon={
                        !pixEnabled ? undefined : isPixComplete ? (
                          <CheckCircleIcon />
                        ) : (
                          <WarningAmberIcon />
                        )
                      }
                      label={!pixEnabled ? 'Desativado' : isPixComplete ? 'Ativo' : 'Incompleto'}
                      color={!pixEnabled ? 'default' : isPixComplete ? 'success' : 'warning'}
                      sx={{ fontWeight: 700 }}
                    />
                    <FormControlLabel
                      control={
                        <Controller
                          name="pixEnabled"
                          control={control}
                          render={({ field }) => (
                            <Switch
                              checked={field.value}
                              onChange={(e) => field.onChange(e.target.checked)}
                              color="primary"
                              slotProps={{
                                input: {
                                  // Named by the section and the visible state, so the spoken name
                                  // contains the visible "Ativado/Desativado" (WCAG 2.5.3).
                                  'aria-labelledby': 'financial-pix-heading financial-pix-state',
                                },
                              }}
                            />
                          )}
                        />
                      }
                      label={pixEnabled ? 'Ativado' : 'Desativado'}
                      slotProps={{ typography: { id: 'financial-pix-state' } }}
                      sx={{ m: 0 }}
                    />
                  </Stack>
                </Box>

                {pixEnabled && (
                  <Stack spacing={2.5} sx={{ pt: 1 }}>
                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <FormControl fullWidth size="small">
                          <InputLabel id="pix-key-type-label">Tipo de Chave Pix</InputLabel>
                          <Controller
                            name="pixKeyType"
                            control={control}
                            render={({ field }) => (
                              <Select
                                {...field}
                                labelId="pix-key-type-label"
                                id="pix-key-type-select"
                                label="Tipo de Chave Pix"
                              >
                                <MenuItem value="cpf">CPF</MenuItem>
                                <MenuItem value="cnpj">CNPJ</MenuItem>
                                <MenuItem value="email">E-mail</MenuItem>
                                <MenuItem value="phone">Telefone / Celular</MenuItem>
                                <MenuItem value="random">Chave Aleatória</MenuItem>
                              </Select>
                            )}
                          />
                        </FormControl>
                      </Grid>

                      <Grid size={{ xs: 12, sm: 8 }}>
                        <TextField
                          label="Chave Pix"
                          size="small"
                          fullWidth
                          {...muiInput(register('pixKey'))}
                          placeholder={
                            pixKeyType === 'email'
                              ? 'exemplo@email.com'
                              : pixKeyType === 'phone'
                                ? '+55 (11) 99999-9999'
                                : pixKeyType === 'cpf'
                                  ? '000.000.000-00'
                                  : pixKeyType === 'cnpj'
                                    ? '00.000.000/0001-00'
                                    : 'Chave aleatória EVP'
                          }
                          helperText={
                            errors.pixKey?.message ||
                            'Chave Pix registrada na sua instituição financeira'
                          }
                          error={Boolean(errors.pixKey)}
                        />
                      </Grid>
                    </Grid>
                  </Stack>
                )}
              </Card>

              {/* 3. Configuração de Transferência Bancária (RF 12.1.2 B) */}
              <Card
                variant="outlined"
                sx={{
                  borderRadius: 2,
                  borderColor: bankEnabled ? 'primary.light' : 'divider',
                  boxShadow: bankEnabled ? 'var(--app-shadow-xs)' : 'none',
                  p: { xs: 2, sm: 2.5 },
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: { xs: 'column', sm: 'row' },
                    justifyContent: 'space-between',
                    alignItems: { xs: 'flex-start', sm: 'center' },
                    gap: 1.5,
                    mb: 2,
                  }}
                >
                  <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
                    <AccountBalanceIcon aria-hidden sx={{ color: 'primary.main', fontSize: 28 }} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        id="financial-bank-heading"
                        component="h2"
                        variant="subtitle1"
                        sx={{ fontWeight: 700 }}
                      >
                        Transferência Bancária (TED / DOC / Mesma Instituição)
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Dados de conta corrente ou poupança para transferências diretas.
                      </Typography>
                    </Box>
                  </Stack>

                  <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center' }}>
                    <Chip
                      size="small"
                      icon={
                        !bankEnabled ? undefined : isBankComplete ? (
                          <CheckCircleIcon />
                        ) : (
                          <WarningAmberIcon />
                        )
                      }
                      label={!bankEnabled ? 'Desativado' : isBankComplete ? 'Ativo' : 'Incompleto'}
                      color={!bankEnabled ? 'default' : isBankComplete ? 'success' : 'warning'}
                      sx={{ fontWeight: 700 }}
                    />
                    <FormControlLabel
                      control={
                        <Controller
                          name="bankEnabled"
                          control={control}
                          render={({ field }) => (
                            <Switch
                              checked={field.value}
                              onChange={(e) => field.onChange(e.target.checked)}
                              color="primary"
                              slotProps={{
                                input: {
                                  // Named by the section and the visible state, so the spoken name
                                  // contains the visible "Ativado/Desativado" (WCAG 2.5.3).
                                  'aria-labelledby': 'financial-bank-heading financial-bank-state',
                                },
                              }}
                            />
                          )}
                        />
                      }
                      label={bankEnabled ? 'Ativado' : 'Desativado'}
                      slotProps={{ typography: { id: 'financial-bank-state' } }}
                      sx={{ m: 0 }}
                    />
                  </Stack>
                </Box>

                {bankEnabled && (
                  <Stack spacing={2} sx={{ pt: 1 }}>
                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 8 }}>
                        <TextField
                          label="Instituição Bancária"
                          size="small"
                          fullWidth
                          required
                          {...muiInput(register('bankName'))}
                          placeholder="Ex: Banco do Brasil, Bradesco, Nubank..."
                          error={Boolean(errors.bankName)}
                          helperText={errors.bankName?.message}
                        />
                      </Grid>

                      <Grid size={{ xs: 12, sm: 4 }}>
                        <TextField
                          label="Código do Banco"
                          size="small"
                          fullWidth
                          required
                          {...muiInput(register('bankNumber'))}
                          placeholder="Ex: 001, 237, 260"
                          error={Boolean(errors.bankNumber)}
                          helperText={errors.bankNumber?.message || '3 dígitos COMPE (ex.: 001)'}
                          slotProps={{
                            htmlInput: { maxLength: 3, inputMode: 'numeric' },
                          }}
                        />
                      </Grid>

                      <Grid size={{ xs: 12, sm: 4 }}>
                        <TextField
                          label="Agência"
                          size="small"
                          fullWidth
                          required
                          {...muiInput(register('agency'))}
                          placeholder="Ex: 1234 ou 1234-5"
                          error={Boolean(errors.agency)}
                          helperText={errors.agency?.message}
                        />
                      </Grid>

                      <Grid size={{ xs: 12, sm: 4 }}>
                        <TextField
                          label="Número da Conta com Dígito"
                          size="small"
                          fullWidth
                          required
                          {...muiInput(register('account'))}
                          placeholder="Ex: 98765-4"
                          error={Boolean(errors.account)}
                          helperText={errors.account?.message}
                        />
                      </Grid>

                      <Grid size={{ xs: 12, sm: 4 }}>
                        <FormControl fullWidth size="small">
                          <InputLabel id="account-type-label">Tipo de Conta</InputLabel>
                          <Controller
                            name="accountType"
                            control={control}
                            render={({ field }) => (
                              <Select
                                {...field}
                                labelId="account-type-label"
                                id="account-type-select"
                                label="Tipo de Conta"
                              >
                                <MenuItem value="corrente">Conta Corrente</MenuItem>
                                <MenuItem value="poupanca">Conta Poupança</MenuItem>
                                <MenuItem value="pagamento">Conta de Pagamento</MenuItem>
                              </Select>
                            )}
                          />
                        </FormControl>
                      </Grid>

                      <Grid size={{ xs: 12, sm: 7 }}>
                        <TextField
                          label="Nome Completo do Titular"
                          size="small"
                          fullWidth
                          required
                          {...muiInput(register('holderName'))}
                          placeholder="Ex: Nome do titular da conta"
                          error={Boolean(errors.holderName)}
                          helperText={errors.holderName?.message}
                        />
                      </Grid>

                      <Grid size={{ xs: 12, sm: 5 }}>
                        <TextField
                          label="CPF / CNPJ do Titular"
                          size="small"
                          fullWidth
                          required
                          {...muiInput(register('holderDocument'))}
                          placeholder="000.000.000-00"
                          error={Boolean(errors.holderDocument)}
                          helperText={
                            errors.holderDocument?.message ||
                            'Exibido de forma mascarada aos apoiadores (CPF)'
                          }
                        />
                      </Grid>
                    </Grid>

                    <FormHelperText>
                      Apoiadores poderão copiar cada dado individualmente ou todos de uma vez para
                      colar no aplicativo bancário.
                    </FormHelperText>
                  </Stack>
                )}
              </Card>

              <Divider />

              {/* Botões de Ação Final */}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column-reverse', sm: 'row' },
                  justifyContent: 'flex-end',
                  alignItems: { xs: 'stretch', sm: 'center' },
                  gap: 1.5,
                  pt: 1,
                  '& .MuiButton-root': {
                    ...FORM_ACTION_BUTTON_SX,
                    width: { xs: '100%', sm: 'auto' },
                  },
                }}
              >
                <PillButton
                  href="/profile/about"
                  tone="primarySoftOutline"
                  size="medium"
                  aria-label="Voltar para o perfil"
                  sx={{ px: 3 }}
                >
                  Voltar
                </PillButton>

                <PillButton
                  type="button"
                  tone="primarySoftOutline"
                  size="medium"
                  onClick={() => setPreviewOpen(true)}
                  sx={{ px: 3 }}
                >
                  <VisibilityOutlinedIcon sx={{ fontSize: 18, mr: 0.75 }} />
                  Visualizar Prévia
                </PillButton>

                <PillButton
                  type="submit"
                  tone="primaryFilled"
                  size="medium"
                  loading={saving}
                  disabled={wait.waiting}
                  sx={{ px: 4 }}
                >
                  <SaveOutlinedIcon sx={{ fontSize: 18, mr: 0.75 }} />
                  {wait.label ?? 'Salvar Configurações'}
                </PillButton>
              </Box>
              <RetryWaitStatus wait={wait} />
            </Stack>
          </Box>
        </CardContent>
      </Card>

      {/* Diálogo de confirmação de senha para alterações em PIX ou dados bancários */}
      <Dialog
        open={Boolean(pendingSubmit)}
        onClose={closePasswordDialog}
        maxWidth="xs"
        fullWidth
        aria-labelledby="confirm-financial-save-title"
        aria-describedby="confirm-financial-save-desc"
        slotProps={{
          paper: {
            sx: {
              borderRadius: { xs: 2.5, sm: 3 },
              p: { xs: 0.5, sm: 1 },
              m: { xs: 1.5, sm: 2 },
              width: { xs: 'calc(100% - 24px)', sm: 'auto' },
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
          }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <LockOutlinedIcon aria-hidden sx={{ color: 'primary.main', fontSize: 22 }} />
            <Typography
              id="confirm-financial-save-title"
              variant="h6"
              component="h2"
              sx={{ fontWeight: 700, color: 'primary.main' }}
            >
              Confirmar alteração financeira
            </Typography>
          </Stack>
          <IconButton
            aria-label="Fechar confirmação de senha"
            onClick={closePasswordDialog}
            disabled={saving}
            size="small"
            sx={{ minWidth: 44, minHeight: 44 }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ pt: 1 }}>
          <Box component={SiteForm} onSubmit={handleConfirmPasswordSubmit} noValidate>
            <Stack spacing={2.5}>
              <Typography id="confirm-financial-save-desc" variant="body2" color="text.secondary">
                Por segurança, alterações na chave Pix ou nos dados bancários exigem a confirmação
                da sua senha atual. Também enviaremos um alerta de segurança para o seu e-mail.
              </Typography>

              <PasswordField
                key={passwordResetKey}
                id="financial-confirm-current-password"
                label="Senha atual"
                toggleName="senha"
                value={currentPassword}
                onChange={(value) => {
                  setCurrentPassword(value);
                  if (passwordError) setPasswordError(undefined);
                }}
                autoComplete="current-password"
                // Cleared after a refusal: the new, empty field takes the focus with the error.
                autoFocus={Boolean(passwordError)}
                error={passwordError}
                required
              />

              <Stack
                direction={{ xs: 'column-reverse', sm: 'row' }}
                spacing={1.5}
                useFlexGap
                sx={{ justifyContent: 'flex-end', pt: 0.5 }}
              >
                <PillButton
                  type="button"
                  tone="primarySoftOutline"
                  size="medium"
                  onClick={closePasswordDialog}
                  disabled={saving}
                  sx={{ ...FORM_ACTION_BUTTON_SX, width: { xs: '100%', sm: 'auto' } }}
                >
                  Cancelar
                </PillButton>
                <PillButton
                  type="submit"
                  tone="primaryFilled"
                  size="medium"
                  loading={saving}
                  disabled={wait.waiting}
                  sx={{ ...FORM_ACTION_BUTTON_SX, width: { xs: '100%', sm: 'auto' } }}
                >
                  {wait.label ?? 'Confirmar e salvar'}
                </PillButton>
              </Stack>
            </Stack>
          </Box>
        </DialogContent>
      </Dialog>

      {/* Modal de Prévia do Apoiador */}
      <DonationModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        missionaryName={resolvedMissionaryName}
        isOwnProfile={true}
        financialConfig={previewFinancialConfig}
      />
    </>
  );
}
