-- =====================================================
-- BUSINESS LOGIC & DATA INTEGRITY MIGRATION
-- Run this SQL in Supabase SQL Editor AFTER the initial schema
-- =====================================================

-- =====================================================
-- 1. APARTMENT STATS VIEW (auto-calculated room counts + status)
-- =====================================================
CREATE OR REPLACE VIEW apartment_stats AS
SELECT
  a.id,
  a.building_id,
  a.apartment_number,
  a.floor_number,
  a.num_rooms AS configured_rooms,
  a.num_bathrooms,
  a.has_electricity,
  a.has_water,
  a.has_internet,
  a.is_furnished,
  a.notes,
  COALESCE(rc.total, 0) AS total_rooms,
  COALESCE(rc.occupied, 0) AS occupied_rooms,
  COALESCE(rc.available, 0) AS available_rooms,
  COALESCE(rc.reserved, 0) AS reserved_rooms,
  COALESCE(rc.maintenance, 0) AS maintenance_rooms,
  CASE
    WHEN COALESCE(rc.total, 0) = 0 THEN 'no_rooms'
    WHEN COALESCE(rc.occupied, 0) = rc.total THEN 'fully_occupied'
    WHEN COALESCE(rc.occupied, 0) > 0 AND COALESCE(rc.occupied, 0) < rc.total THEN 'partially_occupied'
    WHEN COALESCE(rc.available, 0) = rc.total THEN 'available'
    WHEN COALESCE(rc.maintenance, 0) = rc.total THEN 'maintenance'
    ELSE 'available'
  END AS calculated_status,
  a.created_at,
  a.updated_at
FROM apartments a
LEFT JOIN (
  SELECT
    apartment_id,
    COUNT(*) AS total,
    COUNT(*) FILTER (WHERE status = 'occupied') AS occupied,
    COUNT(*) FILTER (WHERE status = 'available') AS available,
    COUNT(*) FILTER (WHERE status = 'reserved') AS reserved,
    COUNT(*) FILTER (WHERE status = 'maintenance') AS maintenance
  FROM rooms
  GROUP BY apartment_id
) rc ON rc.apartment_id = a.id;

-- =====================================================
-- 2. UNIQUE CONSTRAINTS (prevent duplicates)
-- =====================================================
ALTER TABLE tenants ADD CONSTRAINT unique_tenant_phone UNIQUE (phone);
ALTER TABLE tenants ADD CONSTRAINT unique_tenant_email UNIQUE (email);

-- =====================================================
-- 3. AUTO-SYNC ROOM STATUS FROM CONTRACTS
-- =====================================================
CREATE OR REPLACE FUNCTION sync_room_status_on_contract()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.status = 'active' AND OLD.status IS DISTINCT FROM 'active') THEN
    UPDATE rooms SET status = 'occupied' WHERE id = NEW.room_id;
  ELSIF TG_OP = 'UPDATE' AND NEW.status IN ('expired', 'terminated') AND OLD.status = 'active' THEN
    IF NOT EXISTS (
      SELECT 1 FROM contracts WHERE room_id = NEW.room_id AND status = 'active' AND id != NEW.id
    ) THEN
      UPDATE rooms SET status = 'available' WHERE id = NEW.room_id;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (
      SELECT 1 FROM contracts WHERE room_id = OLD.room_id AND status = 'active' AND id != OLD.id
    ) THEN
      UPDATE rooms SET status = 'available' WHERE id = OLD.room_id;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_sync_room_status ON contracts;
CREATE TRIGGER trigger_sync_room_status
  AFTER INSERT OR UPDATE OR DELETE ON contracts
  FOR EACH ROW EXECUTE FUNCTION sync_room_status_on_contract();

-- =====================================================
-- 4. PREVENT PAYMENTS FOR INACTIVE CONTRACTS
-- =====================================================
CREATE OR REPLACE FUNCTION validate_payment()
RETURNS TRIGGER AS $$
DECLARE
  contract_status TEXT;
  existing_payment RECORD;
BEGIN
  SELECT status INTO contract_status FROM contracts WHERE id = NEW.contract_id;

  IF contract_status IS NULL THEN
    RAISE EXCEPTION 'Contract not found';
  END IF;

  IF contract_status != 'active' THEN
    RAISE EXCEPTION 'Payments can only be recorded for active contracts. This contract is: %', contract_status;
  END IF;

  FOR existing_payment IN
    SELECT id FROM payments
    WHERE contract_id = NEW.contract_id
      AND payment_month = NEW.payment_month
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
  LOOP
    RAISE EXCEPTION 'A payment for this billing period already exists';
  END LOOP;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_validate_payment ON payments;
CREATE TRIGGER trigger_validate_payment
  BEFORE INSERT OR UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION validate_payment();

-- =====================================================
-- 5. PREVENT OVERLAPPING ACTIVE CONTRACTS FOR SAME ROOM
-- =====================================================
CREATE OR REPLACE FUNCTION validate_contract()
RETURNS TRIGGER AS $$
DECLARE
  overlapping RECORD;
BEGIN
  IF NEW.end_date <= NEW.start_date THEN
    RAISE EXCEPTION 'End date must be after start date';
  END IF;

  FOR overlapping IN
    SELECT id FROM contracts
    WHERE room_id = NEW.room_id
      AND status = 'active'
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND start_date <= NEW.end_date
      AND end_date >= NEW.start_date
  LOOP
    RAISE EXCEPTION 'This room already has an active contract for this period';
  END LOOP;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_validate_contract ON contracts;
CREATE TRIGGER trigger_validate_contract
  BEFORE INSERT OR UPDATE ON contracts
  FOR EACH ROW EXECUTE FUNCTION validate_contract();

-- =====================================================
-- 6. RESTRICT DELETION OF RECORDS WITH RELATED DATA
-- =====================================================
CREATE OR REPLACE FUNCTION prevent_building_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM apartments WHERE building_id = OLD.id) THEN
    RAISE EXCEPTION 'Cannot delete building: it still contains apartments. Remove all apartments first.';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_prevent_building_delete ON buildings;
CREATE TRIGGER trigger_prevent_building_delete
  BEFORE DELETE ON buildings
  FOR EACH ROW EXECUTE FUNCTION prevent_building_delete();

CREATE OR REPLACE FUNCTION prevent_apartment_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM rooms WHERE apartment_id = OLD.id) THEN
    RAISE EXCEPTION 'Cannot delete apartment: it still contains rooms. Remove all rooms first.';
  END IF;
  IF EXISTS (SELECT 1 FROM utilities WHERE apartment_id = OLD.id) THEN
    RAISE EXCEPTION 'Cannot delete apartment: it has utility records. Remove utility records first.';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_prevent_apartment_delete ON apartments;
CREATE TRIGGER trigger_prevent_apartment_delete
  BEFORE DELETE ON apartments
  FOR EACH ROW EXECUTE FUNCTION prevent_apartment_delete();

CREATE OR REPLACE FUNCTION prevent_room_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM contracts WHERE room_id = OLD.id AND status = 'active') THEN
    RAISE EXCEPTION 'Cannot delete room: it has an active contract. Terminate or expire the contract first.';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_prevent_room_delete ON rooms;
CREATE TRIGGER trigger_prevent_room_delete
  BEFORE DELETE ON rooms
  FOR EACH ROW EXECUTE FUNCTION prevent_room_delete();

CREATE OR REPLACE FUNCTION prevent_tenant_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM contracts WHERE tenant_id = OLD.id AND status = 'active') THEN
    RAISE EXCEPTION 'Cannot delete tenant: they have an active contract. Terminate the contract first.';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_prevent_tenant_delete ON tenants;
CREATE TRIGGER trigger_prevent_tenant_delete
  BEFORE DELETE ON tenants
  FOR EACH ROW EXECUTE FUNCTION prevent_tenant_delete();
