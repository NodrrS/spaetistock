import { useMemo, useState } from 'react';
import { FlashList } from '@shopify/flash-list';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  NotebookPen,
  PackageCheck,
  Plus,
  Share2,
  Trash2,
  Truck,
  X,
} from 'lucide-react-native';
import {
  Button,
  Chip,
  PressableFeedback,
  SearchField,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { View } from 'react-native';
import { ConfirmDialog, InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { QuantityStepper } from '@/components/spaeti/QuantityStepper';
import {
  formatDateTime,
  formatTime,
  formatEuro,
  formatOrderQuantity,
  formatOrderQuantityLong,
  formatPositions,
  formatUnits,
} from '@/lib/format';
import { hapticSuccess, hapticTap } from '@/lib/haptics';
import { orderNoteDraft } from '@/lib/notes';
import { latestOpenOrderBySupplier, onOrderByProduct } from '@/lib/ordering';
import { type ShareResult, shareText } from '@/lib/shareText';
import { useDevicePrefs } from '@/lib/devicePrefs';
import { lowStockProducts, reorderLines, useInventoryStore } from '@/lib/store';
import {
  type Order,
  type OrderLine,
  ORDER_UNIT_MODE_LABELS,
  ORDER_UNIT_MODES,
  type OrderUnitMode,
  packCount,
  type Product,
  reorderQuantity,
  roundUpToPack,
} from '@/lib/types';

type Row =
  | { kind: 'title'; id: string; title: string; hint?: string }
  | { kind: 'group'; id: string; supplier: string; lines: OrderLine[]; expanded: boolean }
  | { kind: 'add'; id: string; product: Product }
  | { kind: 'order'; id: string; order: Order }
  | { kind: 'empty'; id: string; title: string; description: string };

function Separator() {
  return <View className="h-3" />;
}

/** Sucht in Name, Lieferant und Barcode. `needle` ist bereits klein geschrieben. */
function matchesQuery(product: Product, needle: string): boolean {
  return (
    product.name.toLowerCase().includes(needle) ||
    product.supplier.toLowerCase().includes(needle) ||
    (product.barcode ?? '').includes(needle)
  );
}

/**
 * Ein über die Suche dazugenommenes Produkt als Bestellposition: die Menge bis zum
 * Sollbestand, und wenn der Bestand den schon erreicht, ein volles Gebinde.
 */
function manualLine(product: Product): OrderLine {
  return {
    productId: product.id,
    name: product.name,
    unit: product.unit,
    packSize: product.packSize,
    quantity: reorderQuantity(product) || roundUpToPack(1, product.packSize),
    purchasePrice: product.purchasePrice,
  };
}

export default function BestellungScreen() {
  const router = useRouter();
  const products = useInventoryStore((state) => state.products);
  const orders = useInventoryStore((state) => state.orders);
  const storeName = useInventoryStore((state) => state.settings.storeName);
  const createOrder = useInventoryStore((state) => state.createOrder);
  const receiveOrder = useInventoryStore((state) => state.receiveOrder);
  const deleteOrder = useInventoryStore((state) => state.deleteOrder);
  const addNote = useInventoryStore((state) => state.addNote);
  const unitMode = useDevicePrefs((state) => state.orderUnitMode);
  const setUnitMode = useDevicePrefs((state) => state.setOrderUnitMode);

  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  /** Nach Kopieren/Teilen: fragen, ob die Liste als bestellt gilt. */
  const [markPrompt, setMarkPrompt] = useState<{ supplier: string; lines: OrderLine[] } | null>(
    null,
  );
  /** Aus dem Vorschlag entfernte Produkte – nur für diese Sitzung. */
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  /** Aufgeklappte Lieferanten; standardmäßig ist alles zugeklappt. */
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  /** Suche über das ganze Sortiment, nicht nur über den Vorschlag. */
  const [query, setQuery] = useState('');
  /** Über die Suche dazugenommene Produkte – nur für diese Sitzung. */
  const [extra, setExtra] = useState<ReadonlySet<string>>(() => new Set());

  const [muted, danger, success] = useThemeColor(['muted', 'danger', 'success']);

  const needle = query.trim().toLowerCase();
  const searching = needle.length > 0;

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  /** Schon bestellt, noch nicht geliefert – zieht der Vorschlag ab. */
  const onOrder = useMemo(() => onOrderByProduct(orders), [orders]);
  const latestOpen = useMemo(() => latestOpenOrderBySupplier(orders), [orders]);

  const groups = useMemo(() => {
    const suggested = lowStockProducts(products, onOrder);
    const suggestedIds = new Set(suggested.map((product) => product.id));
    const added = products.filter(
      (product) => extra.has(product.id) && !suggestedIds.has(product.id),
    );
    const lines = [...reorderLines(suggested, onOrder), ...added.map(manualLine)].filter(
      (line) => !hidden.has(line.productId),
    );
    const supplierById = new Map(products.map((product) => [product.id, product.supplier]));
    const map = new Map<string, OrderLine[]>();
    for (const line of lines) {
      const supplier = supplierById.get(line.productId) ?? 'Sonstige';
      const bucket = map.get(supplier) ?? [];
      bucket.push(line);
      map.set(supplier, bucket);
    }
    return [...map.entries()]
      .map(([supplier, supplierLines]) => ({
        supplier,
        lines: [...supplierLines].sort((a, b) => a.name.localeCompare(b.name, 'de')),
      }))
      .sort((a, b) => a.supplier.localeCompare(b.supplier, 'de'));
  }, [products, hidden, extra, onOrder]);

  /** Während der Suche bleiben nur die Treffer stehen, sonst scrollt man an ihnen vorbei. */
  const visibleGroups = useMemo(() => {
    if (!searching) return groups;
    return groups
      .map((group) => ({
        ...group,
        lines: group.lines.filter((line) => {
          const product = productById.get(line.productId);
          return product !== undefined && matchesQuery(product, needle);
        }),
      }))
      .filter((group) => group.lines.length > 0);
  }, [groups, productById, needle, searching]);

  /** Treffer, die der Vorschlag nicht kennt, weil ihr Bestand über dem Meldebestand liegt. */
  const addable = useMemo(() => {
    if (!searching) return [];
    const onList = new Set(groups.flatMap((group) => group.lines.map((line) => line.productId)));
    return products
      .filter((product) => !onList.has(product.id) && matchesQuery(product, needle))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }, [products, groups, needle, searching]);

  const quantityFor = (line: OrderLine) => quantities[line.productId] ?? line.quantity;

  /** Nimmt ein gesuchtes Produkt in den Vorschlag auf, auch wenn der Bestand noch reicht. */
  const addToSuggestion = (product: Product) => {
    hapticTap();
    setHidden((current) => {
      if (!current.has(product.id)) return current;
      const next = new Set(current);
      next.delete(product.id);
      return next;
    });
    setExtra((current) => {
      const next = new Set(current);
      next.add(product.id);
      return next;
    });
    setExpanded((current) => {
      const next = new Set(current);
      next.add(product.supplier);
      return next;
    });
  };

  /**
   * Im Gebinde-Modus zaehlt der Stepper Kisten statt Einheiten. Angebrochene
   * Mengen aus dem Stueck-Modus werden dabei auf volle Gebinde aufgerundet,
   * damit Anzeige, Summe und Bestellung dieselbe Menge meinen.
   */
  const handleUnitMode = (mode: OrderUnitMode) => {
    hapticTap();
    if (mode === 'gebinde') {
      setQuantities((current) => {
        const next = { ...current };
        for (const group of groups) {
          for (const line of group.lines) {
            const quantity = next[line.productId] ?? line.quantity;
            const rounded = roundUpToPack(quantity, line.packSize);
            if (rounded !== quantity) next[line.productId] = rounded;
          }
        }
        return next;
      });
    }
    setUnitMode(mode);
  };

  const toggleSupplier = (supplier: string) => {
    hapticTap();
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(supplier)) next.delete(supplier);
      else next.add(supplier);
      return next;
    });
  };

  /** Nimmt Positionen aus dem Vorschlag – Bestand und Produkt bleiben unberührt. */
  const hideLines = (productIds: string[]) => {
    hapticTap();
    setHidden((current) => {
      const next = new Set(current);
      for (const id of productIds) next.add(id);
      return next;
    });
  };

  const restoreHidden = () => {
    hapticTap();
    setHidden(new Set());
  };

  const openOrders = useMemo(() => orders.filter((order) => order.status === 'offen'), [orders]);

  /** Bestellungen, in denen das gesuchte Produkt vorkommt. */
  const visibleOrders = useMemo(() => {
    if (!searching) return orders;
    return orders.filter((order) =>
      order.lines.some((line) => line.name.toLowerCase().includes(needle)),
    );
  }, [orders, needle, searching]);

  const rows = useMemo<Row[]>(() => {
    const hits = visibleGroups.reduce((sum, group) => sum + group.lines.length, 0);

    let suggestionHint: string | undefined;
    if (searching) {
      if (hits > 0)
        suggestionHint = `${formatPositions(hits)} · Bestellen betrifft nur die Treffer`;
    } else if (groups.length > 0) {
      suggestionHint = 'Vorschlag bis Sollbestand, auf Gebinde gerundet';
    }

    const result: Row[] = [
      { kind: 'title', id: 'title-suggestions', title: 'Nachbestellen', hint: suggestionHint },
    ];

    if (visibleGroups.length === 0) {
      if (searching) {
        result.push({
          kind: 'empty',
          id: 'empty-suggestions',
          title: 'Kein Treffer im Vorschlag',
          description:
            addable.length > 0
              ? 'Das Produkt steht unter „Nicht im Vorschlag“ – von dort kannst du es dazunehmen.'
              : 'Kein Produkt passt zu dieser Suche.',
        });
      } else {
        result.push({
          kind: 'empty',
          id: 'empty-suggestions',
          title: hidden.size > 0 ? 'Alle Vorschläge entfernt' : 'Alles gut gefüllt',
          description:
            hidden.size > 0
              ? 'Mit „zurückholen“ oben sind die entfernten Positionen wieder da.'
              : 'Kein Produkt liegt auf oder unter dem Meldebestand.',
        });
      }
    } else {
      for (const group of visibleGroups) {
        result.push({
          kind: 'group',
          id: `group-${group.supplier}`,
          supplier: group.supplier,
          lines: group.lines,
          // Während der Suche zugeklappte Gruppen würden den Treffer verstecken.
          expanded: searching || expanded.has(group.supplier),
        });
      }
    }

    if (addable.length > 0) {
      result.push({
        kind: 'title',
        id: 'title-addable',
        title: 'Nicht im Vorschlag',
        hint: 'Bestand reicht noch – trotzdem bestellen',
      });
      for (const product of addable) {
        result.push({ kind: 'add', id: `add-${product.id}`, product });
      }
    }

    result.push({
      kind: 'title',
      id: 'title-orders',
      title: 'Bestellungen',
      hint: searching || orders.length === 0 ? undefined : `${openOrders.length} offen`,
    });

    if (visibleOrders.length === 0) {
      result.push({
        kind: 'empty',
        id: 'empty-orders',
        title: searching ? 'Keine Bestellung mit diesem Produkt' : 'Noch keine Bestellung',
        description: searching
          ? 'In den bisherigen Bestellungen kommt es nicht vor.'
          : 'Lege oben eine Bestellung an, dann kannst du hier den Wareneingang buchen.',
      });
    } else {
      for (const order of visibleOrders) {
        result.push({ kind: 'order', id: order.id, order });
      }
    }

    return result;
  }, [
    visibleGroups,
    groups.length,
    addable,
    visibleOrders,
    orders.length,
    openOrders.length,
    expanded,
    hidden.size,
    searching,
  ]);

  const handleCreate = (supplier: string, lines: OrderLine[]) => {
    const payload = lines
      .map((line) => ({ ...line, quantity: quantityFor(line) }))
      .filter((line) => line.quantity > 0);
    if (payload.length === 0) return;
    createOrder(supplier, payload);
    setQuantities((current) => {
      const next = { ...current };
      for (const line of payload) delete next[line.productId];
      return next;
    });
    hapticSuccess();
    setBanner(`Bestellung für ${supplier} angelegt (${formatPositions(payload.length)}).`);
  };

  const orderText = (supplier: string, lines: OrderLine[]) =>
    [
      `Bestellung ${supplier} – ${storeName}`,
      ...lines
        .filter((line) => quantityFor(line) > 0)
        .map(
          (line) =>
            `${formatOrderQuantityLong(quantityFor(line), line.packSize, line.unit, unitMode)} ${
              line.name
            }`,
        ),
    ].join('\n');

  const handleCopy = (supplier: string, lines: OrderLine[]) => {
    void Clipboard.setStringAsync(orderText(supplier, lines));
    setBanner('Bestellliste kopiert.');
    setMarkPrompt({ supplier, lines });
  };

  /** Teilen-Menü des Systems; wo es das nicht gibt, landet die Liste in der Zwischenablage. */
  const handleShare = async (supplier: string, lines: OrderLine[]) => {
    const text = orderText(supplier, lines);
    let result: ShareResult;
    try {
      result = await shareText(text, `Bestellung ${supplier}`);
    } catch {
      result = 'unavailable';
    }

    if (result === 'unavailable') {
      await Clipboard.setStringAsync(text);
      setBanner('Teilen geht auf diesem Gerät nicht – die Liste ist kopiert.');
      setMarkPrompt({ supplier, lines });
      return;
    }
    if (result === 'shared') {
      setBanner('Bestellliste geteilt.');
      setMarkPrompt({ supplier, lines });
    }
  };

  const renderItem = ({ item }: { item: Row }) => {
    if (item.kind === 'title') {
      return (
        <View className="gap-1 pt-2">
          <Typography type="h5">{item.title}</Typography>
          {item.hint ? (
            <Typography type="body-xs" className="text-muted">
              {item.hint}
            </Typography>
          ) : null}
        </View>
      );
    }

    if (item.kind === 'empty') {
      return (
        <View className="bg-surface border-border rounded-2xl border">
          <EmptyState
            title={item.title}
            description={item.description}
            icon={<PackageCheck color={success} size={24} />}
          />
        </View>
      );
    }

    if (item.kind === 'add') {
      const { product } = item;
      return (
        <View className="bg-surface border-border flex-row items-center gap-2 rounded-2xl border p-3">
          <View className="flex-1 gap-0.5">
            <Typography type="body-sm" numberOfLines={1}>
              {product.name}
            </Typography>
            <Typography type="body-xs" className="text-muted">
              {`${product.supplier} · Bestand ${product.stock} / ${product.parLevel}`}
            </Typography>
          </View>
          <Button
            size="sm"
            variant="secondary"
            accessibilityLabel={`${product.name} in den Vorschlag aufnehmen`}
            onPress={() => addToSuggestion(product)}
          >
            <Plus color={muted} size={16} />
            <Button.Label>Hinzufügen</Button.Label>
          </Button>
        </View>
      );
    }

    if (item.kind === 'group') {
      const total = item.lines.reduce(
        (sum, line) => sum + quantityFor(line) * line.purchasePrice,
        0,
      );
      const open = latestOpen.get(item.supplier);
      const Chevron = item.expanded ? ChevronUp : ChevronDown;

      return (
        <View className="bg-surface border-border rounded-2xl border">
          <View className="flex-row items-center gap-1 p-3">
            <PressableFeedback
              onPress={() => toggleSupplier(item.supplier)}
              accessibilityRole="button"
              accessibilityState={{ expanded: item.expanded }}
              className="flex-1 flex-row items-center gap-2 rounded-xl p-1"
            >
              <Truck color={muted} size={18} />
              <View className="flex-1 gap-0.5">
                <Typography type="body" numberOfLines={1} className="font-semibold">
                  {item.supplier}
                </Typography>
                <Typography type="body-xs" className="text-muted">
                  {`${formatPositions(item.lines.length)} · ${formatEuro(total)}`}
                </Typography>
              </View>
              {open ? (
                <Chip variant="soft" color="warning" size="sm">
                  <Chip.Label>
                    {open.createdByName
                      ? `bestellt · ${open.createdByName} ${formatTime(open.createdAt)}`
                      : 'offen'}
                  </Chip.Label>
                </Chip>
              ) : null}
              <Chevron color={muted} size={18} />
            </PressableFeedback>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              accessibilityLabel={`${item.supplier} aus dem Vorschlag entfernen`}
              onPress={() => hideLines(item.lines.map((line) => line.productId))}
            >
              <X color={muted} size={16} />
            </Button>
          </View>

          {item.expanded ? (
            <View className="gap-3 px-4 pb-4">
              <View className="gap-3">
                {item.lines.map((line) => {
                  const info = productById.get(line.productId);
                  const quantity = quantityFor(line);
                  const inPacks = unitMode === 'gebinde' && line.packSize > 1;
                  return (
                    <View key={line.productId} className="gap-2">
                      <View className="flex-row items-center gap-2">
                        <Typography type="body-sm" numberOfLines={1} className="flex-1">
                          {line.name}
                        </Typography>
                        <Typography type="body-xs" className="text-muted">
                          {`${info?.stock ?? 0} / ${info?.parLevel ?? 0}${
                            onOrder.get(line.productId)
                              ? ` · unterwegs ${onOrder.get(line.productId) ?? 0}`
                              : ''
                          }`}
                        </Typography>
                      </View>
                      <View className="flex-row items-center gap-2">
                        <QuantityStepper
                          value={inPacks ? packCount(quantity, line.packSize) : quantity}
                          step={1}
                          onChange={(next) =>
                            setQuantities((current) => ({
                              ...current,
                              [line.productId]: inPacks ? next * line.packSize : next,
                            }))
                          }
                        />
                        <Typography type="body-xs" className="text-muted flex-1">
                          {inPacks
                            ? `= ${formatUnits(quantity, line.unit)}`
                            : `${line.unit} · Gebinde ${line.packSize}`}
                        </Typography>
                        <Button
                          isIconOnly
                          size="sm"
                          variant="ghost"
                          accessibilityLabel={`${line.name} aus dem Vorschlag entfernen`}
                          onPress={() => hideLines([line.productId])}
                        >
                          <X color={muted} size={16} />
                        </Button>
                      </View>
                    </View>
                  );
                })}
              </View>

              <View className="border-border flex-row items-center gap-2 border-t pt-3">
                <Typography type="body-sm" className="text-muted flex-1">
                  {`Einkauf ${formatEuro(total)}`}
                </Typography>
                <Button
                  isIconOnly
                  size="sm"
                  variant="secondary"
                  accessibilityLabel="Liste kopieren"
                  onPress={() => handleCopy(item.supplier, item.lines)}
                >
                  <Copy color={muted} size={16} />
                </Button>
                <Button
                  isIconOnly
                  size="sm"
                  variant="secondary"
                  accessibilityLabel="Liste teilen"
                  onPress={() => void handleShare(item.supplier, item.lines)}
                >
                  <Share2 color={muted} size={16} />
                </Button>
                <Button size="sm" onPress={() => handleCreate(item.supplier, item.lines)}>
                  <Button.Label>Bestellen</Button.Label>
                </Button>
              </View>
            </View>
          ) : null}
        </View>
      );
    }

    const { order } = item;
    const total = order.lines.reduce((sum, line) => sum + line.quantity * line.purchasePrice, 0);

    return (
      <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
        <View className="flex-row items-center gap-2">
          <Typography type="body" className="flex-1 font-semibold">
            {order.supplier}
          </Typography>
          <Chip variant="soft" color={order.status === 'offen' ? 'warning' : 'success'} size="sm">
            <Chip.Label>{order.status === 'offen' ? 'offen' : 'geliefert'}</Chip.Label>
          </Chip>
        </View>

        <Typography type="body-xs" className="text-muted">
          {`${formatDateTime(order.createdAt)}${
            order.createdByName ? ` · ${order.createdByName}` : ''
          } · ${formatPositions(order.lines.length)} · ${formatEuro(total)}`}
        </Typography>

        <View className="gap-1">
          {order.lines.map((line) => (
            <View key={line.productId} className="flex-row items-center gap-2">
              <Typography type="body-sm" numberOfLines={1} className="flex-1">
                {line.name}
              </Typography>
              <Typography type="body-sm" className="text-muted">
                {formatOrderQuantity(line.quantity, line.packSize, line.unit, unitMode)}
              </Typography>
            </View>
          ))}
        </View>

        <View className="flex-row gap-2">
          {order.status === 'offen' ? (
            <Button
              size="sm"
              className="flex-1"
              onPress={() => {
                receiveOrder(order.id);
                hapticSuccess();
                setBanner(`Wareneingang für ${order.supplier} gebucht.`);
              }}
            >
              <Button.Label>Wareneingang buchen</Button.Label>
            </Button>
          ) : (
            <Typography type="body-xs" className="text-muted flex-1">
              {order.receivedAt
                ? `Geliefert ${formatDateTime(order.receivedAt)}${
                    order.receivedByName ? ` · ${order.receivedByName}` : ''
                  }`
                : 'Geliefert'}
            </Typography>
          )}
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            accessibilityLabel={`Bestellung ${order.supplier} zu den Notizen schicken`}
            onPress={() => {
              hapticTap();
              const note = addNote(orderNoteDraft(order, unitMode));
              router.push({ pathname: '/notiz/[id]', params: { id: note.id } });
            }}
          >
            <NotebookPen color={muted} size={16} />
          </Button>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            accessibilityLabel="Bestellung löschen"
            onPress={() => setOrderToDelete(order)}
          >
            <Trash2 color={danger} size={16} />
          </Button>
        </View>
      </View>
    );
  };

  const header = (
    <View className="gap-3 pb-2">
      {banner ? <InfoBanner message={banner} /> : null}
      {products.length > 0 ? (
        <SearchField value={query} onChange={setQuery}>
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Produkt, Lieferant oder Barcode" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      ) : null}
      <View className="flex-row items-center gap-2">
        <Typography type="body-sm" className="text-muted flex-1">
          Menge in
        </Typography>
        {ORDER_UNIT_MODES.map((mode) => {
          const active = mode === unitMode;
          return (
            <Chip
              key={mode}
              size="sm"
              variant={active ? 'primary' : 'secondary'}
              color={active ? 'accent' : 'default'}
              accessibilityState={{ selected: active }}
              onPress={() => handleUnitMode(mode)}
            >
              <Chip.Label>{ORDER_UNIT_MODE_LABELS[mode]}</Chip.Label>
            </Chip>
          );
        })}
      </View>
      {hidden.size > 0 ? (
        <View className="flex-row">
          <Chip size="sm" variant="secondary" onPress={restoreHidden}>
            <Chip.Label>{`${hidden.size} entfernt · zurückholen`}</Chip.Label>
          </Chip>
        </View>
      ) : null}
    </View>
  );

  return (
    <View className="bg-background flex-1">
      <FlashList
        data={rows}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        extraData={unitMode}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      />

      <ConfirmDialog
        isOpen={markPrompt !== null}
        onOpenChange={(value) => {
          if (!value) setMarkPrompt(null);
        }}
        title="Als bestellt markieren?"
        description="Dann zählen die Mengen als unterwegs, bis du den Wareneingang buchst – so bestellt niemand im Team dasselbe noch einmal."
        confirmLabel="Ja, bestellt"
        cancelLabel="Nur kopiert"
        onConfirm={() => {
          if (markPrompt) handleCreate(markPrompt.supplier, markPrompt.lines);
          setMarkPrompt(null);
        }}
      />

      <ConfirmDialog
        isOpen={orderToDelete !== null}
        onOpenChange={(value) => {
          if (!value) setOrderToDelete(null);
        }}
        title="Bestellung löschen"
        description="Die Bestellung wird entfernt. Bereits gebuchte Wareneingänge bleiben im Bestand."
        confirmLabel="Löschen"
        destructive
        onConfirm={() => {
          if (orderToDelete) deleteOrder(orderToDelete.id);
          setOrderToDelete(null);
        }}
      />
    </View>
  );
}
