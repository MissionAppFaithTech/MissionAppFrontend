'use client';

import { useId, useRef, useState, type MouseEvent } from 'react';
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import IconButton, { type IconButtonProps } from '@mui/material/IconButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import { useAuthGate } from '@/components/auth/useAuthGate';
import ReportDialog from '@/components/report/ReportDialog';
import { REPORT_TARGET_LABELS, type ReportTargetType } from '@/types/report';

type ReportKebabMenuProps = {
  targetType: ReportTargetType;
  targetId: string;
  sx?: IconButtonProps['sx'];
};

/**
 * Kebab (3 dots) button whose menu holds "Denunciar" (RF 16). A member gets the
 * report modal; a visitor is asked to log in first (RF 1.4.1). The modal opens
 * once the menu has closed and given focus back to the kebab, so closing the
 * modal returns focus there too.
 */
export default function ReportKebabMenu({ targetType, targetId, sx }: ReportKebabMenuProps) {
  const menuId = useId();
  const buttonId = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const reportRequested = useRef(false);
  const { guard, authDialog } = useAuthGate();
  const target = `${targetType === 'post' ? 'esta' : 'este'} ${REPORT_TARGET_LABELS[targetType]}`;

  return (
    <>
      <IconButton
        id={buttonId}
        aria-label={`Mais opções d${targetType === 'post' ? 'a' : 'o'} ${REPORT_TARGET_LABELS[targetType]}`}
        aria-haspopup="menu"
        aria-controls={anchor ? menuId : undefined}
        aria-expanded={anchor ? 'true' : undefined}
        onClick={(event: MouseEvent<HTMLElement>) => setAnchor(event.currentTarget)}
        sx={[
          { color: 'text.secondary', width: 44, height: 44, flexShrink: 0 },
          ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
        ]}
      >
        <MoreVertIcon aria-hidden />
      </IconButton>
      <Menu
        anchorEl={anchor}
        // The menu is named by its button (WCAG 4.1.2); aria-controls points at the list.
        slotProps={{
          list: { id: menuId, 'aria-labelledby': buttonId },
          transition: {
            onExited: () => {
              if (!reportRequested.current) return;
              reportRequested.current = false;
              guard(`denunciar ${target}`, () => setDialogOpen(true));
            },
          },
        }}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem
          sx={{ color: 'error.main', minHeight: 44 }}
          onClick={() => {
            reportRequested.current = true;
            setAnchor(null);
          }}
        >
          <ListItemIcon sx={{ color: 'inherit' }}>
            <FlagOutlinedIcon fontSize="small" aria-hidden />
          </ListItemIcon>
          Denunciar
        </MenuItem>
      </Menu>
      {authDialog}
      <ReportDialog
        open={dialogOpen}
        targetType={targetType}
        targetId={targetId}
        onClose={() => setDialogOpen(false)}
      />
    </>
  );
}
