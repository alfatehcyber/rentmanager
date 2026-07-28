import { supabase } from './supabase'

async function getCurrentUser() {
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

async function getCurrentUserId() {
  const user = await getCurrentUser()
  return user?.id || null
}

export async function createAuditLog({ action, entityType, entityId, previousValue, newValue, notes }) {
  const user = await getCurrentUser()
  await supabase.from('audit_logs').insert({
    user_id: user?.id, action, entity_type: entityType, entity_id: entityId,
    previous_value: previousValue || null, new_value: newValue || null, notes
  })
}

export async function createNotification({ title, message, type = 'info', link, entityType, entityId, priority = 0 }) {
  const user = await getCurrentUser()
  await supabase.from('notifications').insert({
    user_id: user?.id, title, message, type, link, entity_type: entityType, entity_id: entityId, priority
  })
}

export async function logTenantActivity({ tenantId, activityType, title, description, entityType, entityId, amount, metadata }) {
  const userId = await getCurrentUserId()
  await supabase.from('tenant_activities').insert({
    tenant_id: tenantId, user_id: userId, activity_type: activityType, title, description,
    entity_type: entityType, entity_id: entityId, amount: amount || null, metadata: metadata || null
  })
}

export async function generatePaymentSchedule(contract) {
  const userId = await getCurrentUserId()
  const start = new Date(contract.start_date)
  const end = new Date(contract.end_date)
  const payments = []
  const current = new Date(start)

  while (current <= end) {
    const paymentMonth = new Date(current.getFullYear(), current.getMonth(), 1)
    payments.push({
      contract_id: contract.id, tenant_id: contract.tenant_id, room_id: contract.room_id,
      user_id: userId,
      amount: contract.monthly_rent,
      payment_month: paymentMonth.toISOString().split('T')[0],
      status: 'pending', payment_type: 'rent',
      notes: `Auto-generated for ${paymentMonth.toLocaleDateString('default', { month: 'long', year: 'numeric' })}`
    })
    current.setMonth(current.getMonth() + 1)
  }

  if (payments.length > 0) {
    const { error } = await supabase.from('payments').insert(payments)
    if (error) throw error
  }
  return payments.length
}

export async function createContractWorkflow(formData, tenantName, roomNumber) {
  const userId = await getCurrentUserId()
  const { data: contract, error: contractError } = await supabase
    .from('contracts').insert({ ...formData, user_id: userId }).select().single()
  if (contractError) throw contractError

  await supabase.from('rooms').update({ status: 'occupied' }).eq('id', formData.room_id)

  const paymentCount = await generatePaymentSchedule(contract)

  if (formData.deposit_amount > 0) {
    await supabase.from('deposits').insert({
      tenant_id: formData.tenant_id, contract_id: contract.id, user_id: userId,
      amount: formData.deposit_amount, status: 'held'
    })
  }

  await logTenantActivity({
    tenantId: formData.tenant_id, activityType: 'contract_signed',
    title: 'Contract Signed', description: `Signed contract for Room ${roomNumber}`,
    entityType: 'contract', entityId: contract.id, amount: formData.monthly_rent
  })

  if (formData.deposit_amount > 0) {
    await logTenantActivity({
      tenantId: formData.tenant_id, activityType: 'deposit_paid',
      title: 'Deposit Paid', description: `Deposit of RM ${formData.deposit_amount} paid`,
      entityType: 'deposit', entityId: contract.id, amount: formData.deposit_amount
    })
  }

  await createAuditLog({
    action: 'CONTRACT_CREATED', entityType: 'contract', entityId: contract.id,
    newValue: contract, notes: `Contract created for ${tenantName} in Room ${roomNumber}. ${paymentCount} payment(s) generated.`
  })

  await createNotification({
    title: 'New Contract Created',
    message: `${tenantName} assigned to Room ${roomNumber}. ${paymentCount} monthly payment(s) scheduled.`,
    type: 'success', link: '/contracts', entityType: 'contract', entityId: contract.id
  })

  return contract
}

export async function terminateContractWorkflow(contractId, reason, tenantName, roomNumber) {
  const { data: before } = await supabase.from('contracts').select('*').eq('id', contractId).single()

  const { data: contract, error } = await supabase
    .from('contracts').update({ status: 'terminated', notes: reason || 'Terminated by admin' })
    .eq('id', contractId).select().single()
  if (error) throw error

  const hasOtherActive = await supabase
    .from('contracts').select('id')
    .eq('room_id', before.room_id).eq('status', 'active').neq('id', contractId).limit(1)

  if (!hasOtherActive.data?.length) {
    await supabase.from('rooms').update({ status: 'available' }).eq('id', before.room_id)
  }

  await supabase.from('payments')
    .update({ status: 'cancelled', notes: 'Contract terminated' })
    .eq('contract_id', contractId).eq('status', 'pending')

  await logTenantActivity({
    tenantId: before.tenant_id, activityType: 'contract_terminated',
    title: 'Contract Terminated', description: `Contract terminated. ${reason || ''}`,
    entityType: 'contract', entityId: contractId
  })

  await createAuditLog({
    action: 'CONTRACT_TERMINATED', entityType: 'contract', entityId: contractId,
    previousValue: before, newValue: contract,
    notes: `Contract terminated for ${tenantName} in Room ${roomNumber}. ${reason || 'No reason provided'}`
  })

  await createNotification({
    title: 'Contract Terminated',
    message: `Contract for ${tenantName} (Room ${roomNumber}) terminated. Room is now available.`,
    type: 'warning', link: '/contracts', entityType: 'contract', entityId: contractId
  })

  return contract
}

export async function expireContractWorkflow(contractId) {
  const { data: before } = await supabase.from('contracts').select('*').eq('id', contractId).single()

  const { data: contract } = await supabase
    .from('contracts').update({ status: 'expired' }).eq('id', contractId).select().single()

  const hasOtherActive = await supabase
    .from('contracts').select('id')
    .eq('room_id', before.room_id).eq('status', 'active').neq('id', contractId).limit(1)

  if (!hasOtherActive.data?.length) {
    await supabase.from('rooms').update({ status: 'available' }).eq('id', before.room_id)
  }

  await supabase.from('payments')
    .update({ status: 'cancelled', notes: 'Contract expired' })
    .eq('contract_id', contractId).eq('status', 'pending')

  const tenant = await supabase.from('tenants').select('full_name').eq('id', before.tenant_id).single()
  const room = await supabase.from('rooms').select('room_number').eq('id', before.room_id).single()

  await logTenantActivity({
    tenantId: before.tenant_id, activityType: 'contract_expired',
    title: 'Contract Expired', description: `Contract expired for Room ${room.data?.room_number}`,
    entityType: 'contract', entityId: contractId
  })

  await createAuditLog({
    action: 'CONTRACT_EXPIRED', entityType: 'contract', entityId: contractId,
    previousValue: before, newValue: contract,
    notes: `Contract expired for ${tenant.data?.full_name} in Room ${room.data?.room_number}`
  })

  await createNotification({
    title: 'Contract Expired',
    message: `Contract for ${tenant.data?.full_name} (Room ${room.data?.room_number}) has expired.`,
    type: 'danger', link: '/contracts', entityType: 'contract', entityId: contractId
  })

  return contract
}

export async function recordPaymentWorkflow(paymentData, tenantName, roomNumber) {
  const userId = await getCurrentUserId()
  const paymentMonth = new Date(paymentData.payment_month).toLocaleDateString('default', { month: 'long', year: 'numeric' })

  const { data: payment, error } = await supabase
    .from('payments').insert({ ...paymentData, user_id: userId }).select().single()
  if (error) throw error

  if (paymentData.status === 'paid') {
    await supabase.from('payments')
      .update({ payment_date: paymentData.payment_date || new Date().toISOString().split('T')[0] })
      .eq('id', payment.id)

    await logTenantActivity({
      tenantId: paymentData.tenant_id, activityType: 'payment_made',
      title: 'Payment Received', description: `Payment of RM ${paymentData.amount} for ${paymentMonth}`,
      entityType: 'payment', entityId: payment.id, amount: paymentData.amount
    })
  }

  await createAuditLog({
    action: `PAYMENT_${paymentData.status.toUpperCase()}`, entityType: 'payment', entityId: payment.id,
    newValue: payment, notes: `Payment for ${tenantName} (Room ${roomNumber}) - ${paymentMonth}`
  })

  return payment
}

export async function markPaymentPaid(paymentId) {
  const { data: before } = await supabase.from('payments').select('*').eq('id', paymentId).single()

  const { data: payment, error } = await supabase
    .from('payments').update({ status: 'paid', payment_date: new Date().toISOString().split('T')[0] })
    .eq('id', paymentId).select().single()
  if (error) throw error

  await logTenantActivity({
    tenantId: before.tenant_id, activityType: 'payment_made',
    title: 'Payment Received', description: `Payment of RM ${before.amount} marked as paid`,
    entityType: 'payment', entityId: paymentId, amount: before.amount
  })

  return payment
}

export async function distributeUtilityBill(billId, method = 'equal', occupiedOnly = true) {
  const userId = await getCurrentUserId()
  const { data: bill, error: billError } = await supabase
    .from('utility_bills').select('*').eq('id', billId).single()
  if (billError) throw billError

  await supabase.from('utility_distributions').delete().eq('utility_bill_id', billId)

  let roomQuery = supabase.from('rooms')
    .select('id, room_number')
    .eq('apartment_id', bill.apartment_id)
    .is('deleted_at', null)

  if (occupiedOnly) {
    roomQuery = roomQuery.eq('status', 'occupied')
  }

  const { data: rooms } = await roomQuery
  if (!rooms?.length) return

  const equalAmount = Math.round(bill.total_amount / rooms.length * 100) / 100
  const percentage = Math.round(100 / rooms.length * 100) / 100

  const distributions = rooms.map(r => ({
    utility_bill_id: billId, room_id: r.id, user_id: userId, amount: equalAmount, percentage
  }))

  if (distributions.length > 0) {
    const { error } = await supabase.from('utility_distributions').insert(distributions)
    if (error) throw error
  }
}

export async function createUtilityBillWorkflow(billData) {
  const userId = await getCurrentUserId()
  const { data: bill, error: billError } = await supabase
    .from('utility_bills').insert({ ...billData, user_id: userId }).select().single()
  if (billError) throw billError

  await distributeUtilityBill(bill.id, billData.distribution_method, billData.occupied_only)

  await createAuditLog({
    action: 'UTILITY_BILL_CREATED', entityType: 'utility_bill', entityId: bill.id,
    newValue: bill, notes: `Utility bill created: ${billData.utility_type} - RM ${billData.total_amount}`
  })

  return bill
}

export async function refundDepositWorkflow(depositId, refundAmount, notes) {
  const { data: before } = await supabase.from('deposits').select('*').eq('id', depositId).single()

  const newStatus = refundAmount >= before.amount ? 'refunded' : 'partially_refunded'
  const { data: deposit, error } = await supabase
    .from('deposits').update({
      status: newStatus, refund_amount: refundAmount,
      refund_date: new Date().toISOString().split('T')[0], refund_notes: notes
    }).eq('id', depositId).select().single()
  if (error) throw error

  if (before.tenant_id) {
    await logTenantActivity({
      tenantId: before.tenant_id, activityType: 'deposit_refunded',
      title: 'Deposit Refunded', description: `Deposit refund of RM ${refundAmount}`,
      entityType: 'deposit', entityId: depositId, amount: refundAmount
    })
  }

  return deposit
}

export async function checkAndNotifyExpiringContracts() {
  const thirtyDaysFromNow = new Date()
  thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30)

  const { data: contracts } = await supabase
    .from('contracts').select('*').eq('status', 'active')
    .lte('end_date', thirtyDaysFromNow.toISOString().split('T')[0])
    .gte('end_date', new Date().toISOString().split('T')[0])

  if (contracts?.length) {
    for (const contract of contracts) {
      const tenant = await supabase.from('tenants').select('full_name').eq('id', contract.tenant_id).single()
      const room = await supabase.from('rooms').select('room_number').eq('id', contract.room_id).single()
      const daysLeft = Math.ceil((new Date(contract.end_date) - new Date()) / (1000 * 60 * 60 * 24))

      const { data: existing } = await supabase
        .from('notifications').select('id')
        .eq('entity_id', contract.id).eq('title', 'Contract Expiring Soon').limit(1)

      if (!existing?.length) {
        await createNotification({
          title: 'Contract Expiring Soon',
          message: `Contract for ${tenant.data?.full_name} (Room ${room.data?.room_number}) expires in ${daysLeft} day(s).`,
          type: 'warning', link: '/contracts', entityType: 'contract', entityId: contract.id, priority: 1
        })
      }
    }
  }
}

export async function autoExpireOverduePayments() {
  const { data: updated } = await supabase.rpc('update_overdue_payments')
  return updated
}

export async function autoExpireContracts() {
  const { data: contracts } = await supabase
    .from('contracts').select('*').eq('status', 'active')
    .lt('end_date', new Date().toISOString().split('T')[0])

  if (contracts?.length) {
    for (const contract of contracts) {
      await expireContractWorkflow(contract.id)
    }
  }
}
