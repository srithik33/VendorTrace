import seedJson from '@/data/seed.json';
import type { RetainItemInput, Supplier, SupplierEvent } from './types';
import { TODAY } from './format';
import {
  eventToMemorySentence,
  supplierProfileMemorySentence,
} from './memoryText';

export const INITIAL_BANK_ID = 'vendortrace-demo';

type SeedFile = {
  suppliers: Supplier[];
  events: SupplierEvent[];
  today: string;
};

export const SEED_DATA = seedJson as unknown as SeedFile;

export function cloneSeedSuppliers(): Supplier[] {
  return SEED_DATA.suppliers.map((supplier) => ({ ...supplier }));
}

export function cloneSeedEvents(): SupplierEvent[] {
  return SEED_DATA.events.map((event) => ({ ...event }));
}

export function buildSeedRetainItems(): RetainItemInput[] {
  const items: RetainItemInput[] = [];
  const supplierById = new Map(SEED_DATA.suppliers.map((supplier) => [supplier.id, supplier]));

  for (const supplier of SEED_DATA.suppliers) {
    items.push({
      text: supplierProfileMemorySentence(supplier),
      supplierId: supplier.id,
      date: TODAY,
      documentId: `supplier-profile-${supplier.id}`,
      context: 'supplier register',
      metadata: {
        kind: 'supplier-profile',
        supplierId: supplier.id,
      },
    });
  }

  for (const event of SEED_DATA.events) {
    const supplier = supplierById.get(event.supplierId);
    if (!supplier) continue;
    items.push({
      text: eventToMemorySentence(event, supplier),
      supplierId: event.supplierId,
      date: event.date,
      documentId: `event-${event.id}`,
      context: 'supplier event record',
      metadata: {
        kind: 'event',
        eventId: event.id,
        eventType: event.type,
        supplierId: event.supplierId,
        date: event.date,
      },
    });
  }

  return items;
}
