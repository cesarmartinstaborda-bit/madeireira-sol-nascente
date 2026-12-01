import { formatBRL, formatDate } from './formatters';
import { OpenTicketsReport } from './maoDeObra';

const ROW_H = 34;
const PAD = 28;
const WIDTH = 720;

/** Desenha o relatório dos lançamentos em aberto em um canvas (pronto para virar PNG). */
export function drawOpenTicketsCanvas(report: OpenTicketsReport, companyName: string, canvas: HTMLCanvasElement): HTMLCanvasElement {
  const height = PAD * 2 + 86 + ROW_H * (report.rows.length + 2);
  canvas.width = WIDTH * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível neste ambiente.');
  ctx.scale(2, 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, WIDTH, height);

  ctx.fillStyle = '#1b1b1b';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(companyName, PAD, PAD + 18);
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#555555';
  ctx.fillText(`Mão de obra — lançamentos em aberto (emitido em ${new Date().toLocaleDateString('pt-BR')})`, PAD, PAD + 42);

  const cols = { date: PAD, ticket: 170, tons: 470, value: WIDTH - PAD };
  let y = PAD + 86;
  ctx.fillStyle = '#f1f1f1';
  ctx.fillRect(PAD - 8, y - 22, WIDTH - PAD * 2 + 16, ROW_H);
  ctx.fillStyle = '#1b1b1b';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Data', cols.date, y);
  ctx.fillText('Ticket', cols.ticket, y);
  ctx.textAlign = 'right';
  ctx.fillText('Toneladas', cols.tons, y);
  ctx.fillText('Valor', cols.value, y);

  ctx.font = '14px sans-serif';
  for (const r of report.rows) {
    y += ROW_H;
    ctx.textAlign = 'left';
    ctx.fillText(formatDate(r.date), cols.date, y);
    ctx.fillText(r.ticket || '—', cols.ticket, y);
    ctx.textAlign = 'right';
    ctx.fillText(r.tonsText, cols.tons, y);
    ctx.fillText(formatBRL(r.totalValue), cols.value, y);
  }

  y += ROW_H;
  ctx.strokeStyle = '#1b1b1b';
  ctx.beginPath();
  ctx.moveTo(PAD - 8, y - 22);
  ctx.lineTo(WIDTH - PAD + 8, y - 22);
  ctx.stroke();
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TOTAL A RECEBER', cols.date, y);
  ctx.textAlign = 'right';
  ctx.fillText(report.tonsText, cols.tons, y);
  ctx.fillStyle = '#b45309';
  ctx.fillText(formatBRL(report.total), cols.value, y);
  return canvas;
}

/** Gera e baixa a imagem PNG. Devolve `false` quando não há lançamento em aberto. */
export async function downloadOpenTicketsPng(report: OpenTicketsReport, companyName: string): Promise<boolean> {
  if (report.rows.length === 0) return false;
  const canvas = drawOpenTicketsCanvas(report, companyName, document.createElement('canvas'));
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Não foi possível gerar a imagem.');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Mao_de_Obra_em_aberto_${new Date().toISOString().slice(0, 10)}.png`;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
