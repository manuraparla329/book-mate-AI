import assert from 'node:assert/strict';
import express from 'express';
import {libraryStore} from '../src/server/data/store.ts';
import {apiRouter} from '../src/server/routes/api.ts';
import {runLibraryAgent} from '../src/server/services/agentService.ts';
import {
  LibraryError,
  check_availability,
  create_reservation_request,
  recommend_similar_books,
  reject_reservation_request,
  reserve_book,
  search_books,
  smart_book_finder,
} from '../src/server/tools/libraryTools.ts';

async function runAllTests() {
  let passed = 0;
  async function test(name: string, fn: () => void | Promise<void>) {
    libraryStore.resetForTests();
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  }

  // Test Case 1: Search for an available Java book -> display book & ask for confirmation (pending request, no deduction yet)
  await test('TC1: Available Java book returns pending confirmation without deducting copies', async () => {
    const before = check_availability('BK-001');
    const res = await runLibraryAgent('Effective Java', 'STU1001');
    assert.equal(res.decision, 'FOUND_AVAILABLE');
    assert.equal(res.requested_book?.book_id, 'BK-001');
    assert.ok(res.pending_request, 'Expected server-side pending confirmation request');
    assert.equal(res.pending_request.status, 'PENDING');
    const after = check_availability('BK-001');
    assert.equal(after.available_copies, before.available_copies, 'Inventory must not change before confirmation');
  });

  // Test Case 2: Search for an unavailable Java book -> suggest similar available books, exclude original & unavailable
  await test('TC2: Unavailable Java book suggests only available similar books', async () => {
    const res = await runLibraryAgent('Java: The Complete Reference', 'STU1001');
    assert.equal(res.decision, 'FOUND_UNAVAILABLE_WITH_ALTERNATIVES');
    assert.equal(res.requested_book?.book_id, 'BK-003');
    assert.equal(res.requested_availability?.available_copies, 0);
    assert.equal(res.pending_request, undefined, 'Must never create pending reservation for unavailable book');
    assert.ok(res.alternatives && res.alternatives.length > 0, 'Expected similar available books');
    for (const alt of res.alternatives) {
      assert.notEqual(alt.book.book_id, 'BK-003', 'Must not recommend original book');
      assert.ok(alt.availability.available_copies > 0, 'Must exclude unavailable alternatives');
    }
  });

  // Test Case 3: Student rejects alternative -> no reservation created, inventory unchanged
  await test('TC3: Declining an alternative leaves inventory and reservations unchanged', async () => {
    const before = check_availability('BK-001');
    const req = await create_reservation_request('BK-001', 'STU1001', {
      originalBookId: 'BK-003',
      isAlternative: true,
    });
    const rejected = await reject_reservation_request(req.request.request_id, 'STU1001');
    assert.equal(rejected.status, 'REJECTED');
    const after = check_availability('BK-001');
    assert.equal(after.available_copies, before.available_copies);
    assert.equal(libraryStore.getStudentReservations('STU1001').length, 0);

    // Confirming a rejected request must fail
    await assert.rejects(
      () => reserve_book('BK-001', 'STU1001', req.request.request_id),
      (err: unknown) => err instanceof LibraryError && err.code === 'REQUEST_REJECTED',
    );
  });

  // Test Case 4: Student accepts alternative -> reserve selected alternative and return reservation ID
  await test('TC4: Confirming a selected alternative reserves book and returns reservation ID', async () => {
    const before = check_availability('BK-002');
    const req = await create_reservation_request('BK-002', 'STU1002', {
      originalBookId: 'BK-003',
      isAlternative: true,
    });
    const result = await reserve_book('BK-002', 'STU1002', req.request.request_id);
    assert.ok(result.reservation.reservation_id.startsWith('RES-'));
    assert.equal(result.reservation.book_id, 'BK-002');
    assert.equal(result.availability.available_copies, before.available_copies - 1);
  });

  // Test Case 5: Book becomes unavailable before confirmation -> reject reservation and show updated availability
  await test('TC5: Book becoming unavailable before confirmation rejects reservation', async () => {
    const req = await create_reservation_request('BK-004', 'STU1001');
    // Simulate another student checking out all remaining copies before confirmation
    libraryStore.updateBookCopiesUnsafe('BK-004', 0);

    await assert.rejects(
      () => reserve_book('BK-004', 'STU1001', req.request.request_id),
      (err: unknown) =>
        err instanceof LibraryError &&
        err.code === 'BECAME_UNAVAILABLE' &&
        (err.extra?.availability as {available_copies: number})?.available_copies === 0,
    );
    assert.equal(check_availability('BK-004').available_copies, 0);
    assert.equal(libraryStore.getStudentReservations('STU1001').length, 0);
  });

  // Test Case 6: Invalid student ID -> reject reservation
  await test('TC6: Invalid student ID is rejected', async () => {
    await assert.rejects(
      () => create_reservation_request('BK-001', 'INVALID-999'),
      (err: unknown) => err instanceof LibraryError && err.code === 'INVALID_STUDENT',
    );
    await assert.rejects(
      () => reserve_book('BK-001', 'INVALID-999', 'REQ-FAKE'),
      (err: unknown) => err instanceof LibraryError && err.code === 'INVALID_STUDENT',
    );
  });

  // Test Case 7: Direct API / tool reservation without valid confirmation -> reject request
  await test('TC7: Direct reserve_book and POST /api/reservations bypass attempts are blocked', async () => {
    await assert.rejects(
      () => reserve_book('BK-001', 'STU1001'),
      (err: unknown) => err instanceof LibraryError && err.code === 'CONFIRMATION_REQUIRED',
    );

    const app = express();
    app.use(express.json());
    app.use('/api', apiRouter);
    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    try {
      const loginRes = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({student_id: 'STU1001', password: 'library2026'}),
      });
      assert.equal(loginRes.status, 200);
      const loginBody = (await loginRes.json()) as {token: string; student: Record<string, unknown>};
      assert.equal(loginBody.student.password_hash, undefined, 'Password hash must never be exposed');
      assert.equal(loginBody.student.password_salt, undefined, 'Password salt must never be exposed');

      const bypassRes = await fetch(`http://127.0.0.1:${port}/api/reservations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${loginBody.token}`,
        },
        body: JSON.stringify({book_id: 'BK-001'}),
      });
      assert.equal(bypassRes.status, 403);
      const bypassBody = (await bypassRes.json()) as {code: string};
      assert.equal(bypassBody.code, 'CONFIRMATION_REQUIRED');
    } finally {
      server.close();
    }
  });

  // Test Case 8: No similar available books -> explain no suitable alternative exists
  await test('TC8: Unavailable rare archive with no similar available books explains clearly', async () => {
    const similar = recommend_similar_books('BK-025');
    assert.equal(similar.length, 0);
    const res = await runLibraryAgent('Post-Quantum Lattice Cryptography Archive', 'STU1001');
    assert.equal(res.decision, 'FOUND_UNAVAILABLE_NO_ALTERNATIVES');
    assert.equal(res.alternatives?.length ?? 0, 0);
    assert.match(res.message, /(no (suitable )?(available )?alternatives|aren't any (suitable |available )?alternatives|no reservation)/i);
  });

  // Smart Book Finder test
  await test('Smart Book Finder recommends Data Science beginner path with live availability', () => {
    const result = smart_book_finder('I am studying Data Science. Suggest books for beginners.');
    assert.equal(result.detected_topic, 'Data Science');
    assert.equal(result.detected_level, 'beginner');
    assert.ok(result.recommendations.length >= 4);
    const titles = result.recommendations.map((r) => r.book.title);
    assert.ok(titles.some((t) => /Python Programming/i.test(t)));
    assert.ok(titles.some((t) => /Introduction to Data Science/i.test(t)));
    assert.ok(titles.some((t) => /Machine Learning Basics/i.test(t)));
    assert.ok(titles.some((t) => /Statistics for Data Science/i.test(t)));
    for (const r of result.recommendations) {
      assert.ok(r.availability.is_available, 'Smart Finder recommendations must be available');
    }
  });

  // Duplicate reservation & cancellation test
  await test('Duplicate active reservation prevented; cancellation restores copy count', async () => {
    const initial = check_availability('BK-001').available_copies;
    const req1 = await create_reservation_request('BK-001', 'STU1003');
    const confirmed = await reserve_book('BK-001', 'STU1003', req1.request.request_id);
    assert.equal(check_availability('BK-001').available_copies, initial - 1);

    await assert.rejects(
      () => create_reservation_request('BK-001', 'STU1003'),
      (err: unknown) => err instanceof LibraryError && err.code === 'DUPLICATE_RESERVATION',
    );

    const app = express();
    app.use(express.json());
    app.use('/api', apiRouter);
    const server = app.listen(0);
    const port = (server.address() as {port: number}).port;
    try {
      const loginRes = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({student_id: 'STU1003', password: 'library2026'}),
      });
      const {token} = (await loginRes.json()) as {token: string};
      const delRes = await fetch(
        `http://127.0.0.1:${port}/api/reservations/${confirmed.reservation.reservation_id}`,
        {method: 'DELETE', headers: {Authorization: `Bearer ${token}`}},
      );
      assert.equal(delRes.status, 200);
      assert.equal(check_availability('BK-001').available_copies, initial);
    } finally {
      server.close();
    }
  });

  // Empty search handling
  await test('search_books handles unmatched queries gracefully', () => {
    const empty = search_books('NonExistentQuantumCooking999');
    assert.equal(empty.length, 0);
  });

  console.log(`\nAll ${passed} BookMate AI tests passed.`);
}

runAllTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
