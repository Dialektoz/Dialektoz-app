import { notFound } from 'next/navigation';
import { BlockList } from '@/components/editor/blocks/BlockList';

/** Try-out page for the speaking exercise on preview deployments. It does not exist in production. */
const blocks = [
  {
    id: 'demo-speaking',
    type: 'speaking',
    data: {
      prompt: 'El verbo To Be: escucha, repite y compara.',
      phrases: [
        { text: 'I am a student.', tip: 'En "student" no pongas una "e" antes de la "s".' },
        { text: 'You are my friend.', tip: '"Friend" rima con "end".' },
        { text: 'He is a doctor.', tip: 'La "h" de "he" es un soplo suave, no una "j" fuerte.' },
        { text: 'She is very happy.', tip: '"She" empieza como cuando pides silencio: "shhh".' },
        { text: 'It is a big house.', tip: 'La "i" de "it" y "big" es corta, entre "i" y "e".' },
        { text: 'We are from Mexico.', tip: '"We are" suena seguido, casi como "wir".' },
        { text: 'They are at home.', tip: 'En "they" la lengua toca los dientes de arriba.' },
        { text: "I'm not tired.", tip: '"Tired" suena como "táierd".' },
        { text: 'Are you ready?', tip: 'Es una pregunta: sube el tono al final.' },
        { text: "Is this your book?", tip: '"This" termina en "s" suave y "is" en "z".' },
      ],
    },
  },
];

export default function SpeakingDemoPage() {
  if (process.env.VERCEL_ENV === 'production') notFound();
  return (
    <main className="max-w-2xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-foreground">Prueba de speaking</h1>
      <p className="mt-1 text-sm text-muted-foreground">Página de prueba: no guarda nada.</p>
      <BlockList blocks={blocks} />
    </main>
  );
}
