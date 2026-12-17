import type { Quiz } from './types'

const base = import.meta.env.BASE_URL + 'media/'

export const demoQuiz: Quiz = {
  title: 'Demo-Pubquiz',
  rounds: [
    {
      title: 'Aufwärmen',
      questions: [
        { id: 'd1', type: 'abcd', prompt: 'Wie viele Beine hat eine Spinne?', options: ['6', '8', '10', '12'], correct: 'B', points: 1, timeLimit: 30 },
        { id: 'd2', type: 'free', prompt: 'Wie heißt die Hauptstadt von Australien?', correct: 'Canberra', points: 2 },
        { id: 'd3', type: 'slider', prompt: 'In welchem Jahr fiel die Berliner Mauer?', points: 2, timeLimit: 45, slider: { min: 1950, max: 2020, step: 1, correct: 1989, tolerance: 2 } },
      ],
    },
    {
      title: 'Bild, Ton & Film',
      questions: [
        { id: 'd4', type: 'abcd', prompt: 'Welche Farbe hat die Sonne auf diesem Bild?', media: { type: 'image', src: base + 'skyline.svg' }, solutionMedia: { type: 'image', src: base + 'skyline-loesung.svg' }, options: ['Rot', 'Blau', 'Gelb', 'Grün'], correct: 'C', points: 1 },
        { id: 'd5', type: 'free', prompt: 'Wie viele verschiedene Töne hörst du?', media: { type: 'audio', src: base + 'ton.mp3' }, correct: '2; zwei', points: 1 },
        { id: 'd13', type: 'abcd', prompt: 'Welcher der beiden Töne ist höher?', media: { type: 'audio', src: base + 'ton-tief.mp3' }, moreMedia: [{ type: 'audio', src: base + 'ton-hoch.mp3' }], options: ['Ton 1', 'Ton 2', 'Beide gleich', 'Keine Ahnung'], correct: 'B', points: 1 },
        { id: 'd12', type: 'order', prompt: 'Sortiere die Formen nach der Anzahl ihrer Ecken (wenigste zuerst).', options: ['dreieck', 'viereck', 'fuenfeck', 'sechseck'].map(f => base + `form-${f}.svg`), points: 2 },
        { id: 'd6', type: 'slider', prompt: 'Wie viele Sekunden dauert dieses Video?', media: { type: 'video', src: base + 'clip.mp4' }, points: 1, slider: { min: 0, max: 20, step: 1, unit: 's', correct: 5, tolerance: 0 } },
      ],
    },
    {
      title: 'Für Profis',
      questions: [
        { id: 'd9', type: 'abcd', prompt: 'Welche dieser Tiere sind Säugetiere?', options: ['Wal', 'Hai', 'Fledermaus', 'Pinguin'], correct: 'AC', points: 2 },
        { id: 'd10', type: 'free', prompt: 'Nennt drei der vier Jahreszeiten.', answerCount: 3, correct: 'Frühling/Frühjahr; Sommer; Herbst; Winter', points: 3 },
        { id: 'd7', type: 'order', prompt: 'Sortiere die Planeten nach Entfernung zur Sonne (nächster zuerst).', options: ['Merkur', 'Venus', 'Erde', 'Mars', 'Jupiter'], points: 3 },
        { id: 'd8', type: 'match', prompt: 'Ordne jedem Land seine Hauptstadt zu.', pairs: [['Frankreich', 'Paris'], ['Spanien', 'Madrid'], ['Italien', 'Rom'], ['Portugal', 'Lissabon']], points: 4 },
        { id: 'd11', type: 'task', prompt: 'Baut als Team eine menschliche Pyramide und zeigt sie dem Quizmaster!', correct: '3 P. für die höchste Pyramide', points: 3 },
      ],
    },
  ],
}
