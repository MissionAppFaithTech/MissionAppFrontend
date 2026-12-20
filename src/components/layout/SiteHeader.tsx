'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Box, Drawer, IconButton, Stack, Typography, useMediaQuery, useTheme } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import LoginIcon from '@mui/icons-material/Login';
import MenuIcon from '@mui/icons-material/Menu';
import Link from 'next/link';
import Logo from '@/components/common/Logo';
import PillButton from '@/components/common/PillButton';
import PageNavbar from '@/components/layout/PageNavbar';
import { scrollToSection, scrollToTop } from '@/lib/a11y';

const MOBILE_MENU_ID = 'site-mobile-menu';

const navLinks = [
  { label: 'Início', href: '/', sectionId: 'inicio' },
  { label: 'Visão', href: '/#objetivo', sectionId: 'objetivo' },
  { label: 'Campanha', href: '/#campanha', sectionId: 'campanha' },
  { label: 'Para Igrejas', href: '/bring-mission-app-to-your-church', sectionId: 'para-igrejas' },
  { label: 'Explorar', href: '/#explorar', sectionId: 'explorar' },
  { label: 'Perguntas frequentes', href: '/#faq', sectionId: 'faq' },
];

const navLinkSx = (isActive: boolean) => ({
  display: 'inline-block',
  py: 0.5,
  textDecoration: isActive ? 'underline' : 'none',
  textDecorationThickness: '2px',
  textUnderlineOffset: '6px',
  textDecorationColor: 'var(--app-nav-active)',
  color: isActive ? 'var(--app-nav-active)' : 'text.primary',
  fontFamily: 'inherit',
  fontWeight: 500,
  whiteSpace: 'nowrap' as const,
  fontSize: { xs: '0.8125rem', sm: '0.875rem', md: '0.95rem' },
  transition: 'color 0.2s ease',
  cursor: 'pointer',
  '&:hover': {
    color: 'var(--app-nav-active)',
    textDecoration: 'underline',
  },
});

const SCROLL_THRESHOLD_PX = 8;

function subscribeToPageScroll(onStoreChange: () => void) {
  const options: AddEventListenerOptions = { passive: true, capture: true };
  // NOTE: scroll não borbulha. No capture o evento chega mesmo quando quem
  // rola é o documento, não a window.
  document.addEventListener('scroll', onStoreChange, options);
  window.addEventListener('scroll', onStoreChange, options);
  return () => {
    document.removeEventListener('scroll', onStoreChange, options);
    window.removeEventListener('scroll', onStoreChange, options);
  };
}

function isPageScrolled() {
  const top = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop;
  return top > SCROLL_THRESHOLD_PX;
}

function isPageScrolledOnServer() {
  return false;
}

const mobileNavLinkSx = (isActive: boolean) => ({
  display: 'block',
  py: 1.5,
  textDecoration: 'none',
  color: isActive ? 'var(--app-nav-active)' : 'text.primary',
  fontFamily: 'inherit',
  fontWeight: 500,
  fontSize: '1.05rem',
  borderBottom: '1px solid',
  borderColor: 'divider',
  // Underline marks the current section too, so color is not the only cue (WCAG 1.4.1).
  textDecorationLine: isActive ? 'underline' : 'none',
  textDecorationThickness: '2px',
  textUnderlineOffset: '6px',
  textDecorationColor: 'var(--app-nav-active)',
  transition: 'color 0.2s ease',
  cursor: 'pointer',
  '&:hover': {
    color: 'var(--app-nav-active)',
  },
});

export default function SiteHeader() {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const [activeSection, setActiveSection] = useState('inicio');
  const scrolled = useSyncExternalStore(
    subscribeToPageScroll,
    isPageScrolled,
    isPageScrolledOnServer
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const sectionIds = navLinks.map(({ sectionId }) => sectionId);

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);

        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: '-35% 0px -55% 0px', threshold: [0, 0.25, 0.5] }
    );

    sectionIds.forEach((id) => {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    });

    return () => observer.disconnect();
  }, []);

  const closeMobileMenu = () => setMobileOpen(false);

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href.startsWith('/#') || href.startsWith('#')) {
      const id = href.replace('/#', '').replace('#', '');
      if (document.getElementById(id)) {
        e.preventDefault();
        closeMobileMenu();
        window.history.pushState(null, '', `#${id}`);
        // After the drawer closes, so its focus restore does not pull focus back.
        requestAnimationFrame(() => scrollToSection(id));
      }
    } else if (href === '/') {
      e.preventDefault();
      scrollToTop();
      window.history.pushState(null, '', '/');
      closeMobileMenu();
    }
  };

  return (
    <>
      <PageNavbar variant="landing" scrolled={scrolled}>
        <Box
          sx={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: { xs: 1, sm: 2, md: 3 },
          }}
        >
          <Logo size={isDesktop ? 'lg' : 'md'} variant="auto" />

          <Box
            component="nav"
            aria-label="Navegação principal"
            sx={{
              flex: 1,
              display: { xs: 'none', md: 'flex' },
              alignItems: 'center',
              justifyContent: 'center',
              gap: { md: 2.5, lg: 4 },
              minWidth: 0,
            }}
          >
            {navLinks.map(({ label, href, sectionId }) => (
              <Typography
                key={href}
                variant="body1"
                component={Link}
                href={href}
                aria-current={activeSection === sectionId ? 'location' : undefined}
                onClick={(e) => handleNavClick(e, href)}
                sx={navLinkSx(activeSection === sectionId)}
              >
                {label}
              </Typography>
            ))}
          </Box>

          <Box
            sx={{
              ml: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: { xs: 1, sm: 1.5 },
            }}
          >
            <PillButton
              href="/login"
              size="small"
              tone="cta"
              startIcon={<LoginIcon aria-hidden />}
              sx={{
                flexShrink: 0,
                // 44px touch target at every width (WCAG 2.5.5).
                minHeight: 44,
                px: { xs: 1.75, sm: 2.5 },
                fontSize: { xs: '0.875rem', sm: '0.9375rem' },
                fontWeight: 700,
                // NOTE: filled navy (white text) stands out on the transparent hero header
                boxShadow: 'var(--app-shadow-xs)',
                '& .MuiButton-startIcon': { mr: 0.75 },
              }}
            >
              Entrar
            </PillButton>

            {/* RF 1.4.1: the sign-up invitation stays in sight on wide screens; phones
                get it in the menu below, next to "Entrar". */}
            <PillButton
              href="/select-role"
              size="small"
              tone="mission"
              sx={{
                display: { xs: 'none', md: 'inline-flex' },
                flexShrink: 0,
                minHeight: 44,
                px: 2.5,
                fontSize: '0.9375rem',
                fontWeight: 700,
              }}
            >
              Cadastre-se
            </PillButton>

            <IconButton
              aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
              aria-expanded={mobileOpen}
              aria-controls={MOBILE_MENU_ID}
              onClick={() => setMobileOpen((open) => !open)}
              sx={{
                display: { xs: 'inline-flex', md: 'none' },
                color: 'text.primary',
                minWidth: 44,
                minHeight: 44,
              }}
            >
              {mobileOpen ? <CloseIcon /> : <MenuIcon />}
            </IconButton>
          </Box>
        </Box>
      </PageNavbar>

      <Drawer
        anchor="right"
        open={mobileOpen && !isDesktop}
        onClose={closeMobileMenu}
        aria-label="Menu de navegação móvel"
        ModalProps={{ keepMounted: true }}
        slotProps={{ paper: { id: MOBILE_MENU_ID } }}
        sx={{
          display: { md: 'none' },
          '& .MuiDrawer-paper': {
            width: 'min(100vw, 320px)',
            px: 2.5,
            py: 2.5,
            bgcolor: 'background.paper',
            color: 'text.primary',
          },
        }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Logo size="sm" variant="auto" />
          <IconButton
            aria-label="Fechar menu"
            onClick={closeMobileMenu}
            sx={{ color: 'text.primary', minWidth: 44, minHeight: 44 }}
          >
            <CloseIcon />
          </IconButton>
        </Box>

        <Stack component="nav" aria-label="Navegação mobile" spacing={0} sx={{ flex: 1 }}>
          {navLinks.map(({ label, href, sectionId }) => (
            <Typography
              key={href}
              component={Link}
              href={href}
              aria-current={activeSection === sectionId ? 'location' : undefined}
              onClick={(e) => handleNavClick(e, href)}
              sx={mobileNavLinkSx(activeSection === sectionId)}
            >
              {label}
            </Typography>
          ))}
        </Stack>

        <Stack spacing={1.5} sx={{ mt: 3, pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
          <PillButton
            href="/select-role"
            tone="primaryFilled"
            fullWidth
            onClick={closeMobileMenu}
            sx={{
              minHeight: 44,
              fontSize: '0.95rem',
              fontWeight: 700,
            }}
          >
            Cadastre-se
          </PillButton>

          <PillButton
            href="/login"
            tone="primaryOutline"
            fullWidth
            onClick={closeMobileMenu}
            sx={{
              minHeight: 44,
              fontSize: '0.95rem',
              fontWeight: 600,
              '&:hover': {
                borderColor: (theme) =>
                  theme.palette.mode === 'dark' ? 'primary.main' : 'primary.dark',
                bgcolor: 'primary.main',
                color: 'primary.contrastText',
              },
            }}
          >
            Entrar
          </PillButton>
        </Stack>
      </Drawer>
    </>
  );
}
