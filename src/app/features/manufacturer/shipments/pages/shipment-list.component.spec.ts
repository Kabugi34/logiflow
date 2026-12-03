import { orderNeedsPickingOrPacking } from './shipment-list.component';

describe('orderNeedsPickingOrPacking', () => {
  const line = (picked: number, packed: number) => ({
    requestedQuantity: 10,
    pickedQuantity: picked,
    packedQuantity: packed,
  });

  it('keeps a paid order that still needs picking or packing', () => {
    expect(orderNeedsPickingOrPacking({
      fulfilmentStatus: 'INVENTORY_EXCEPTION',
      lines: [line(0, 0)],
    })).toBe(true);
    expect(orderNeedsPickingOrPacking({
      fulfilmentStatus: 'PICKING',
      lines: [line(10, 0)],
    })).toBe(true);
  });

  it('hides orders that are already moving or fully packed', () => {
    expect(orderNeedsPickingOrPacking({
      fulfilmentStatus: 'IN_TRANSIT',
      lines: [line(0, 0)],
    })).toBe(false);
    expect(orderNeedsPickingOrPacking({
      fulfilmentStatus: 'DELIVERED',
      lines: [line(10, 10)],
    })).toBe(false);
    expect(orderNeedsPickingOrPacking({
      fulfilmentStatus: 'READY_FOR_DISPATCH',
      lines: [line(10, 10)],
    })).toBe(false);
    expect(orderNeedsPickingOrPacking({
      fulfilmentStatus: 'PICKING',
      lines: [line(10, 10)],
    })).toBe(false);
  });
});
