import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ImpactProjectStateGate from '@/components/profile/ImpactProjectStateGate';
import { OwnerProfileProvider } from '@/components/profile/OwnerProfileProvider';
import { getMissionaryImpactProject } from '@/services/impactProject.service';
import { emptyProfile } from '@/services/profile.service';
import type { ImpactProjectData } from '@/types/profile';

vi.mock('@/services/impactProject.service', () => ({ getMissionaryImpactProject: vi.fn() }));

const fetchProject = vi.mocked(getMissionaryImpactProject);

const project = (title: string): ImpactProjectData => ({
  id: title,
  title,
  description: 'Descrição',
  imageUrl: '',
});

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function gate(missionaryId?: string) {
  return (
    <OwnerProfileProvider profile={{ ...emptyProfile, missionaryId }}>
      <ImpactProjectStateGate loadingLabel="Carregando o projeto" skeletonHeight={200}>
        {(loaded, reload) => (
          <>
            <p>{loaded ? `Projeto: ${loaded.title}` : 'Sem projeto'}</p>
            <button type="button" onClick={reload}>
              Recarregar
            </button>
          </>
        )}
      </ImpactProjectStateGate>
    </OwnerProfileProvider>
  );
}

describe('ImpactProjectStateGate', () => {
  beforeEach(() => {
    fetchProject.mockReset();
  });

  it('has no project to load without a missionary id', () => {
    render(gate(undefined));

    expect(screen.getByText('Sem projeto')).toBeInTheDocument();
    expect(fetchProject).not.toHaveBeenCalled();
  });

  it('announces the loading and then shows the missionary project', async () => {
    fetchProject.mockResolvedValue(project('Escola'));
    render(gate('m-1'));

    expect(screen.getByRole('status', { name: 'Carregando o projeto' })).toHaveAttribute(
      'aria-busy',
      'true'
    );
    expect(await screen.findByText('Projeto: Escola')).toBeInTheDocument();
    expect(fetchProject).toHaveBeenCalledWith('m-1');
  });

  it('loads the project again on reload', async () => {
    const user = userEvent.setup();
    fetchProject.mockResolvedValueOnce(null).mockResolvedValueOnce(project('Nova escola'));
    render(gate('m-1'));

    await user.click(await screen.findByRole('button', { name: 'Recarregar' }));

    expect(await screen.findByText('Projeto: Nova escola')).toBeInTheDocument();
    expect(fetchProject).toHaveBeenCalledTimes(2);
  });

  it('shows the error with a retry action that loads again', async () => {
    const user = userEvent.setup();
    fetchProject
      .mockRejectedValueOnce(new Error('Serviço indisponível'))
      .mockResolvedValueOnce(project('Escola'));
    render(gate('m-1'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Serviço indisponível');
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByText('Projeto: Escola')).toBeInTheDocument();
  });

  it('falls back to a generic message when the failure has none', async () => {
    fetchProject.mockRejectedValue('offline');
    render(gate('m-1'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar o seu projeto de impacto'
    );
  });

  it('ignores the answers for a missionary that is no longer shown', async () => {
    const first = deferred<ImpactProjectData | null>();
    const failed = deferred<ImpactProjectData | null>();
    fetchProject
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(failed.promise)
      .mockResolvedValueOnce(project('Do segundo'));
    const { rerender } = render(gate('m-1'));

    rerender(gate('m-2'));
    rerender(gate('m-3'));
    first.resolve(project('Do primeiro'));
    failed.reject(new Error('Falhou o segundo'));

    expect(await screen.findByText('Projeto: Do segundo')).toBeInTheDocument();
    await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(3));
    expect(screen.queryByText('Projeto: Do primeiro')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
