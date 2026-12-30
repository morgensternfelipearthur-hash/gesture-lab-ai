import type { LabEvents } from '../core/events/labEvents';
import type { ExperienceId } from '../types';

export const EXPERIENCES: readonly { id: ExperienceId; name: string; line: string }[] = [
  { id: 'air-strings', name: 'Air Strings', line: 'Estique cordas no ar e toque com os dedos.' },
  { id: 'holographic-objects', name: 'Holographic Objects', line: 'Crie, gire e combine objetos de luz com as mãos.' },
  { id: 'biometric-vision', name: 'Biometric Vision', line: 'Veja ossos e crânio desenhados sobre o seu corpo.' },
];
export interface Step { text: string; /** Evento real que conclui o passo. */ until: (keyof LabEvents)[] }
export const TUTORIAL: Record<ExperienceId, readonly Step[]> = {
  'air-strings': [
    { text: 'Junte polegar e indicador nas duas mãos, ao mesmo tempo.', until: ['dual:start'] },
    { text: 'Afaste as mãos para esticar a corda e abra os dedos para soltá-la.', until: ['string:created'] },
    { text: 'Passe a ponta de um dedo pela corda. Mais rápido soa mais forte.', until: ['string:plucked'] },
    { text: 'Pince uma ponta da corda e arraste: mais longa fica mais grave.', until: ['string:grabbed'] },
    { text: 'Para excluir, arraste a corda até a faixa vermelha embaixo e solte.', until: ['string:deleted'] },
  ],
  'holographic-objects': [
    { text: 'Junte polegar e indicador nas duas mãos para criar um objeto entre elas.', until: ['object:created'] },
    { text: 'Afaste, aproxime e incline as mãos para mudar tamanho e rotação. Depois solte uma delas.', until: ['object:scaled'] },
    { text: 'Pince ou feche a mão sobre o objeto para mover e girar com uma mão só.', until: ['object:grabbed'] },
    { text: 'Com a palma aberta, deslize para o lado para trocar a próxima forma.', until: ['swipe'] },
    { text: 'Segure um objeto em cada mão e sobreponha os dois para combinar.', until: ['object:combined'] },
  ],
  'biometric-vision': [
    { text: 'Mostre uma mão para a câmera.', until: ['hand:found', 'open:start', 'pinch:start'] },
    { text: 'Pince, arraste na diagonal e solte para abrir uma janela. O desenho passa a aparecer só dentro dela.', until: ['window:created'] },
    { text: 'Pince um canto para redimensionar ou feche a mão dentro da janela para movê-la até a faixa vermelha.', until: ['window:deleted'] },
  ],
};
