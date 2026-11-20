import PDFDocument from 'pdfkit';
import { FlightBooking } from './schemas/flight-booking.schema';

export interface TicketLeg {
  flightNumber: string;
  airline: string;
  cabinClass: string;
  from: string; // "CAI - Cairo International (Cairo)"
  to: string;
  departureLocal: string; // "2026-12-20 14:30 (Africa/Cairo)"
  arrivalLocal: string;
  freeBaggage: string; // "1 bag x 23 kg"
}

const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');

/**
 * FLT-23: builds the e-ticket PDF in memory and returns the bytes.
 * Uses only pdfkit's built-in Helvetica font, so no font files are needed.
 */
export function renderETicket(b: FlightBooking & { _id: unknown; createdAt?: Date }, legs: TicketLeg[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `E-ticket ${b.reference}` } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const grey = '#555555';
    const line = () => {
      doc.moveDown(0.5).strokeColor('#cccccc').moveTo(50, doc.y).lineTo(545, doc.y).stroke().moveDown(0.5);
    };

    // header
    doc.font('Helvetica-Bold').fontSize(22).fillColor('#000').text('E-Ticket');
    doc.font('Helvetica').fontSize(10).fillColor(grey).text('Travel Planning & Booking Platform');
    doc.moveDown();
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#000').text(`Booking reference: ${b.reference}`);
    doc.font('Helvetica').fontSize(10).text(`Status: ${label(b.status)}    Trip: ${b.tripType === 'ROUND_TRIP' ? 'Round trip' : 'One way'}`);
    if (b.confirmedAt) doc.text(`Confirmed: ${b.confirmedAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`);
    line();

    // flights
    doc.font('Helvetica-Bold').fontSize(13).text('Flights');
    legs.forEach((l, i) => {
      doc.moveDown(0.4);
      doc.font('Helvetica-Bold').fontSize(11).text(`${i === 0 ? 'Outbound' : 'Return'}: ${l.flightNumber} - ${l.airline} - ${label(l.cabinClass)}`);
      doc.font('Helvetica').fontSize(10);
      doc.text(`From:  ${l.from}`);
      doc.text(`         Departs ${l.departureLocal}`);
      doc.text(`To:      ${l.to}`);
      doc.text(`         Arrives ${l.arrivalLocal}`);
      doc.fillColor(grey).text(`Free baggage per passenger: ${l.freeBaggage}`).fillColor('#000');
    });
    doc.fontSize(8).fillColor(grey).text('All times are local to each airport.').fillColor('#000');
    line();

    // passengers
    doc.font('Helvetica-Bold').fontSize(13).text('Passengers');
    doc.moveDown(0.3);
    b.passengers.forEach((p, i) => {
      const extra = p.extraBags ? ` - extra baggage: ${p.extraBags} bag(s), ${p.extraBaggageKg} kg` : '';
      doc.font('Helvetica-Bold').fontSize(10).text(`${i + 1}. ${p.fullName}`, { continued: true });
      doc.font('Helvetica').text(`  (${label(p.type)})${extra}`);
      doc.fillColor(grey).text(`    Ticket number: ${p.ticketNumber ?? '-'}    Document: ${p.documentNumber}`).fillColor('#000');
    });
    line();

    // price
    doc.font('Helvetica-Bold').fontSize(13).text('Payment');
    doc.font('Helvetica').fontSize(10);
    doc.text(`Fares: ${b.fareTotal.toFixed(2)} ${b.currency}`);
    doc.text(`Extra baggage: ${b.baggageFee.toFixed(2)} ${b.currency}`);
    doc.font('Helvetica-Bold').text(`Total paid: ${b.totalPrice.toFixed(2)} ${b.currency}`);
    line();

    doc.font('Helvetica').fontSize(8).fillColor(grey).text(
      'Cancellations and refunds follow the airline policy you accepted at booking. Please present this e-ticket and a valid ID/passport at check-in.',
    );
    doc.end();
  });
}
