import { CargaRecord, KlabinDatabase, MotoristaRecord, VendaRecord } from '../types';
import { upsertFirestoreRecord, deleteFirestoreRecord } from '../utils/firebaseSync';
import { findDuplicate, plateKey } from '../utils/entryChecks';
import { normalizeSearchText } from '../utils/searchText';

interface UseMotoristaHandlersParams {
  database: KlabinDatabase;
  mutateDatabase: (updater: (prev: KlabinDatabase) => KlabinDatabase) => void;
  showToast: (msg: string) => void;
}

/** Nome sem acento, maiúscula, espaço ou pontuação. */
const compactText = (text?: string) => normalizeSearchText(text).replace(/[^a-z0-9]/g, '');

/**
 * CRUD handlers for the Motoristas registry.
 *
 * Takes the whole `database` rather than just the Motoristas slice: deleting a driver
 * checks Cargas and Vendas for linked records and soft-deletes (INACTIVE) when any exist.
 *
 * `Motoristas` is owned exclusively here — the generic `RecordModal` (App.tsx's
 * `handleSaveRecord`) only ever renders Carga/Depósito forms and never targets this
 * collection. Freight payment handlers live in `useFreightHandlers`: they are keyed by
 * driver but write Cargas/Vendas, not Motoristas.
 */
export function useMotoristaHandlers({
  database,
  mutateDatabase,
  showToast,
}: UseMotoristaHandlersParams) {
  /** Avisa e devolve `false` quando a placa já é de outro motorista. O mesmo nome é permitido. */
  const validateMotorista = (motorista: MotoristaRecord): boolean => {
    // Quem já tem placas repetidas ainda pode editar os outros campos: só uma placa nova é conferida.
    const saved = (database.Motoristas || []).find((m) => m.id === motorista.id);
    if (saved && plateKey(saved.licensePlate) === plateKey(motorista.licensePlate)) return true;
    const duplicate = findDuplicate(database.Motoristas, motorista.licensePlate, (m) => m.licensePlate, motorista.id, plateKey);
    if (!duplicate) return true;
    showToast(
      duplicate.status === 'INACTIVE'
        ? `A placa ${duplicate.licensePlate} já é de "${duplicate.name}", que está inativo. Edite esse cadastro para ativar de novo.`
        : `A placa ${duplicate.licensePlate} já está cadastrada para "${duplicate.name}".`
    );
    return false;
  };

  const handleAddMotorista = (motorista: MotoristaRecord): boolean => {
    if (!validateMotorista(motorista)) return false;
    mutateDatabase((prev) => ({
      ...prev,
      Motoristas: [...(prev.Motoristas || []), motorista],
    }));
    upsertFirestoreRecord('motoristas', motorista);
    showToast(`Motorista ${motorista.name} cadastrado com sucesso.`);
    return true;
  };

  const handleUpdateMotorista = (motorista: MotoristaRecord): boolean => {
    if (!validateMotorista(motorista)) return false;
    mutateDatabase((prev) => ({
      ...prev,
      Motoristas: (prev.Motoristas || []).map((m) => (m.id === motorista.id ? motorista : m)),
    }));
    upsertFirestoreRecord('motoristas', motorista);
    showToast(`Cadastro do motorista ${motorista.name} atualizado.`);
    return true;
  };

  const handleDeleteDriver = (id: string) => {
    const driver = (database.Motoristas || []).find((m) => m.id === id);
    if (!driver) return;

    // Frete já lançado para o motorista: o cadastro é inativado, nunca apagado. O vínculo aqui é mais
    // amplo que o de freightUtils de propósito: na dúvida, inativar preserva o histórico.
    const plate = plateKey(driver.licensePlate);
    const name = compactText(driver.name);
    const isLinked = (record: CargaRecord | VendaRecord): boolean => {
      if ([record.motoristaId, record.driverId, record.driverPlate].includes(driver.id)) return true;
      // Lançamento que já aponta para outro motorista cadastrado é dele, mesmo com nome ou placa iguais.
      if ((database.Motoristas || []).some((m) => m.id === record.driverId || m.id === record.motoristaId)) return false;
      const text = record.driverPlate || '';
      return (
        (plate !== '' && (plateKey(record.licensePlate) === plate || plateKey(text).includes(plate))) ||
        // driverPlate guarda "Nome / Placa" (antigos: "Nome - Placa") ou só o nome.
        (name !== '' && (compactText(text) === name || compactText(text.split(/ [/-] /)[0]) === name))
      );
    };
    const hasLinkedRecords = (database.Cargas || []).some(isLinked) || (database.Vendas || []).some(isLinked);

    if (hasLinkedRecords) {
      // Soft Delete: update status to 'INACTIVE' to preserve relational history
      const inactived = { ...driver, status: 'INACTIVE' as const };
      mutateDatabase((prev) => ({
        ...prev,
        Motoristas: (prev.Motoristas || []).map((m) =>
          m.id === id ? inactived : m
        ),
      }));
      upsertFirestoreRecord('motoristas', inactived);
      showToast(`Motorista "${driver.name}" tem fretes lançados e foi inativado para preservar o histórico.`);
    } else {
      // Hard Delete: remove permanently from database and Firestore
      mutateDatabase((prev) => ({
        ...prev,
        Motoristas: (prev.Motoristas || []).filter((m) => m.id !== id),
      }));
      deleteFirestoreRecord('motoristas', id);
      showToast(`Motorista "${driver.name}" foi excluído permanentemente.`);
    }
  };

  return { handleAddMotorista, handleUpdateMotorista, handleDeleteDriver };
}
