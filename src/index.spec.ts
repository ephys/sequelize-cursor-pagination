import type { ModelStatic } from '@sequelize/core';
import { DataTypes, Op, Sequelize } from '@sequelize/core';
// eslint-disable-next-line no-restricted-imports
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { TEST_databaseCredentials } from './__test-utils__/sequelize.js';
import { SequelizePage } from './index.js';

let sequelize: Sequelize;
let UserModel: ModelStatic<any>;

before(async () => {
  sequelize = new Sequelize(TEST_databaseCredentials);

  UserModel = sequelize.define('User', {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },

    externalId: {
      type: DataTypes.STRING,
      unique: true,
      allowNull: false,
    },
    compositeUnique1: {
      type: DataTypes.STRING,
      unique: 'composite',
      allowNull: false,
    },
    compositeUnique2: {
      type: DataTypes.STRING,
      unique: 'composite',
      allowNull: false,
    },

    firstName: {
      field: 'first_name',
      type: DataTypes.TEXT,
      allowNull: false,
    },
    lastName: {
      field: 'last_name',
      type: DataTypes.TEXT,
      allowNull: false,
    },
    birthDate: {
      field: 'birth_date',
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
  });

  await sequelize.sync({
    force: true,
  });

  await UserModel.bulkCreate([
    {
      id: 5,
      externalId: 'A',
      compositeUnique1: 'A',
      compositeUnique2: '1',
      firstName: 'Alan',
      lastName: 'LastName',
      birthDate: '2000-01-01',
    },
    {
      id: 4,
      externalId: 'B',
      compositeUnique1: 'A',
      compositeUnique2: '2',
      firstName: 'Bernard',
      lastName: 'LastName',
      birthDate: '1970-01-01',
    },
    {
      id: 3,
      externalId: 'C',
      compositeUnique1: 'A',
      compositeUnique2: '3',
      firstName: 'Cedric',
      lastName: 'Anderson',
      birthDate: '1980-01-01',
    },
    {
      id: 2,
      externalId: 'D',
      compositeUnique1: 'A',
      compositeUnique2: '4',
      firstName: 'Cedric',
      lastName: 'Brown',
      birthDate: '1960-01-01',
    },
    {
      id: 6,
      externalId: 'E',
      compositeUnique1: 'A',
      compositeUnique2: '5',
      firstName: 'Dimitri',
      lastName: 'LastName',
      birthDate: '1990-01-01',
    },
    {
      id: 1,
      externalId: 'F',
      compositeUnique1: 'A',
      compositeUnique2: '6',
      firstName: 'Dimitri',
      lastName: 'LastName',
      birthDate: '2010-01-01',
    },
  ]);
});

describe('SequelizePage', () => {
  describe('orderUniqueness', () => {
    it('requires a unique order by default and explains how to fix it', () => {
      assert.throws(
        () =>
          new SequelizePage({
            model: UserModel,
            first: 2,
            order: [['firstName', 'ASC']],
          }),
        {
          message: `The order must include all columns of a primary key or unique index. Without a unique order, pagination may skip or repeat rows.
Ensure your order is stable by doing one of the following options:

- Add unique columns to 'order' manually (recommended).
- Set 'orderUniqueness' to 'append-primary-key' to append missing primary-key columns automatically (warning: this will leak the contents of that column).
- Set 'orderUniqueness' to 'ignore' if you know that your order is unique but the library is not detecting it properly.`,
        },
      );
    });

    it('accepts a primary key, a unique index, or a complete composite unique index', () => {
      for (const order of [
        [['id', 'DESC']],
        [['externalId', 'ASC']],
        [
          ['compositeUnique1', 'ASC'],
          ['compositeUnique2', 'DESC'],
        ],
      ] as const) {
        const page = new SequelizePage({
          model: UserModel,
          first: 2,
          order,
        });

        assert.deepStrictEqual(
          page.cursorKeys,
          order.map(([column]) => column),
        );
      }

      assert.throws(
        () =>
          new SequelizePage({
            model: UserModel,
            first: 2,
            order: [['compositeUnique1', 'ASC']],
            orderUniqueness: 'enforce',
          }),
        /order must include all columns/,
      );
    });

    it('appends only missing primary-key columns and requires a primary key', () => {
      const compositeModel = sequelize.define('OrderCompositePk', {
        id1: { type: DataTypes.INTEGER, primaryKey: true },
        id2: { type: DataTypes.INTEGER, primaryKey: true },
        name: DataTypes.STRING,
      });
      const page = new SequelizePage({
        model: compositeModel,
        first: 2,
        order: [
          ['name', 'ASC'],
          ['id2', 'DESC'],
        ],
        orderUniqueness: 'append-primary-key',
      });
      assert.deepStrictEqual(page.cursorKeys, ['name', 'id2', 'id1']);

      const noPrimaryKey = sequelize.define('OrderNoPk', {
        name: DataTypes.STRING,
      });
      noPrimaryKey.removeAttribute('id');
      assert.throws(
        () =>
          new SequelizePage({
            model: noPrimaryKey,
            first: 2,
            order: [['name', 'ASC']],
          }),
        /order must include all columns/,
      );
      assert.throws(
        () =>
          new SequelizePage({
            model: noPrimaryKey,
            first: 2,
            order: [['name', 'ASC']],
            orderUniqueness: 'append-primary-key',
          }),
        /model has no primary key/,
      );
    });

    it('leaves the order unchanged when ignored and does not pass the option to Sequelize', async () => {
      const page = new SequelizePage({
        model: UserModel,
        first: 2,
        order: [['firstName', 'ASC']],
        orderUniqueness: 'ignore',
        findAll: async (query) => {
          assert.strictEqual('orderUniqueness' in query, false);

          return UserModel.findAll(query);
        },
        count: async (query) => {
          assert.strictEqual('orderUniqueness' in query, false);

          return UserModel.count(query);
        },
      });

      assert.deepStrictEqual(page.cursorKeys, ['firstName']);
      assert.strictEqual((await page.getNodes()).length, 2);
      assert.strictEqual(await page.getTotalCount(), 6);
    });
  });

  it('includes PK in ORDER BY to ensures constant order', async (t) => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 10,
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
      logging: (query) => {
        t.assert.snapshot(query);
      },
    });

    // "Dimitri LastName" (1) should be before "Dimitri LastName" (6)

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasNextPage(), false);
    assert.strictEqual(await page.hasPreviousPage(), false);
  });

  it("does not include extra PK in ORDER BY if it's already present", async (t) => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 10,
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
        ['id', 'DESC'],
      ],
      logging: (query) => {
        t.assert.snapshot(query);
      },
    });

    // "Dimitri LastName" (6) should be before "Dimitri LastName" (1)

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasNextPage(), false);
    assert.strictEqual(await page.hasPreviousPage(), false);
  });

  it('supports returning the first x elements of the set', async (t) => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 2,
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasNextPage(), true);
    assert.strictEqual(await page.hasPreviousPage(), false);
  });

  it('supports returning the last x elements of the set', async (t) => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      last: 2,
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasNextPage(), false);
    assert.strictEqual(await page.hasPreviousPage(), true);
  });

  it('supports returning the first x elements after another cursor', async (t) => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 2,
      after: {
        id: 3,
        firstName: 'Cedric',
        lastName: 'Anderson',
      },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasNextPage(), true);
    assert.strictEqual(await page.hasPreviousPage(), true);
  });

  it('supports returning the last x elements after another cursor', async (t) => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      last: 2,
      after: {
        id: 3,
        firstName: 'Cedric',
        lastName: 'Anderson',
      },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasNextPage(), false);
    assert.strictEqual(await page.hasPreviousPage(), true);
  });

  it('supports returning the first x elements before another cursor', async (t) => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 2,
      before: {
        id: 3,
        firstName: 'Cedric',
        lastName: 'Anderson',
      },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasNextPage(), false);
    assert.strictEqual(await page.hasPreviousPage(), false);
  });

  it('supports returning the last x elements before another cursor', async (t) => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      last: 2,
      before: {
        id: 1,
        firstName: 'Dimitri',
        lastName: 'LastName',
      },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasNextPage(), true);
    assert.strictEqual(await page.hasPreviousPage(), true);
  });

  it('supports filtering', async (t) => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 10,
      after: {
        id: 4,
        firstName: 'Bernard',
        lastName: 'LastName',
      },
      // this WHERE will be joined to the cursor filter using AND
      where: {
        birthDate: { [Op.gte]: '1990-01-01' },
      },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
      logging: (sql) => {
        t.assert.snapshot(sql);
      },
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasNextPage(), false);
    assert.strictEqual(await page.hasPreviousPage(), true);
  });

  it('returns the keys used for the cursor (no unique specified: adds PK)', async () => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'id'],
      model: UserModel,
      first: 10,
      order: [['firstName', 'ASC']],
    });

    assert.deepStrictEqual(page.cursorKeys, ['firstName', 'id']);
  });

  it('returns the keys used for the cursor (Unique specified)', async () => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'externalId'],
      model: UserModel,
      first: 10,
      order: [
        ['firstName', 'ASC'],
        ['externalId', 'ASC'],
      ],
    });

    assert.deepStrictEqual(page.cursorKeys, ['firstName', 'externalId']);
  });

  it('returns the keys used for the cursor (Composite unique partly specified: adds PK)', async () => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'compositeUnique1'],
      model: UserModel,
      first: 10,
      order: [
        ['firstName', 'ASC'],
        ['compositeUnique1', 'ASC'],
      ],
    });

    assert.deepStrictEqual(page.cursorKeys, [
      'firstName',
      'compositeUnique1',
      'id',
    ]);
  });

  it('returns the keys used for the cursor (Composite unique fully specified)', async () => {
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'compositeUnique1', 'compositeUnique2'],
      model: UserModel,
      first: 10,
      order: [
        ['firstName', 'ASC'],
        ['compositeUnique1', 'ASC'],
        ['compositeUnique2', 'ASC'],
      ],
    });

    assert.deepStrictEqual(page.cursorKeys, [
      'firstName',
      'compositeUnique1',
      'compositeUnique2',
    ]);
  });

  // Offset pagination tests
  // Ordered set: Alan(5), Bernard(4), Cedric Anderson(3), Cedric Brown(2), Dimitri(1), Dimitri(6)

  it('offset: skips the first N items when using first', async (t) => {
    // first:2 offset:2 → skip Alan, Bernard → Cedric Anderson(3), Cedric Brown(2)
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 2,
      offset: 2,
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasPreviousPage(), true);
    assert.strictEqual(await page.hasNextPage(), true);
  });

  it('offset: skips the last N items when using last', async (t) => {
    // last:2 offset:2 → skip Dimitri(1), Dimitri(6) from end → Cedric Anderson(3), Cedric Brown(2)
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      last: 2,
      offset: 2,
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasPreviousPage(), true);
    assert.strictEqual(await page.hasNextPage(), true);
  });

  it('offset: can be combined with after cursor (first)', async (t) => {
    // after: Cedric Anderson(3) → set is [Cedric Brown(2), Dimitri(1), Dimitri(6)]
    // offset:1, first:2 → skip Cedric Brown(2) → Dimitri(1), Dimitri(6)
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 2,
      offset: 1,
      after: {
        id: 3,
        firstName: 'Cedric',
        lastName: 'Anderson',
      },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasPreviousPage(), true);
    assert.strictEqual(await page.hasNextPage(), false);
  });

  it('offset: can be combined with after cursor (last)', async (t) => {
    // after: Cedric Anderson(3) → set is [Cedric Brown(2), Dimitri(1), Dimitri(6)]
    // offset:1, last:2 → skip Dimitri(6) from end → Cedric Brown(2), Dimitri(1)
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      last: 2,
      offset: 1,
      after: {
        id: 3,
        firstName: 'Cedric',
        lastName: 'Anderson',
      },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasPreviousPage(), false);
    assert.strictEqual(await page.hasNextPage(), true);
  });

  it('offset: can be combined with before cursor (last)', async (t) => {
    // before: Dimitri(6) → set is [Alan(5), Bernard(4), Cedric Anderson(3), Cedric Brown(2), Dimitri(1)]
    // offset:1, last:2 → skip Dimitri(1) from end → Cedric Anderson(3), Cedric Brown(2)
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      last: 2,
      offset: 1,
      before: {
        id: 6,
        firstName: 'Dimitri',
        lastName: 'LastName',
      },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasPreviousPage(), true);
    assert.strictEqual(await page.hasNextPage(), true);
  });

  it('offset: can be combined with before cursor (first)', async (t) => {
    // before: Dimitri(6) → set is [Alan(5), Bernard(4), Cedric Anderson(3), Cedric Brown(2), Dimitri(1)]
    // offset:1, first:2 → skip Alan(5) → Bernard(4), Cedric Anderson(3)
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 2,
      offset: 1,
      before: {
        id: 6,
        firstName: 'Dimitri',
        lastName: 'LastName',
      },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    t.assert.snapshot(await page.getNodes());
    assert.strictEqual(await page.hasPreviousPage(), true);
    assert.strictEqual(await page.hasNextPage(), true);
  });

  it('offset: offset beyond available items returns empty result', async () => {
    // 6 total items, offset:10, first:2 → nothing to return
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 2,
      offset: 10,
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    assert.strictEqual((await page.getNodes()).length, 0);
    assert.strictEqual(await page.hasPreviousPage(), true);
    assert.strictEqual(await page.hasNextPage(), false);
  });

  it('offset: offset=0 is equivalent to no offset (first)', async () => {
    const withOffset = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 3,
      offset: 0,
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    const withoutOffset = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      attributes: ['firstName', 'lastName', 'id'],
      model: UserModel,
      first: 3,
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
    });

    assert.deepStrictEqual(
      (await withOffset.getNodes()).map((n: any) => n.id),
      (await withoutOffset.getNodes()).map((n: any) => n.id),
    );
    assert.strictEqual(
      await withOffset.hasPreviousPage(),
      await withoutOffset.hasPreviousPage(),
    );
    assert.strictEqual(
      await withOffset.hasNextPage(),
      await withoutOffset.hasNextPage(),
    );
  });

  it('offset: throws when offset is negative', () => {
    assert.throws(
      () =>
        new SequelizePage({
          orderUniqueness: 'append-primary-key',
          attributes: ['firstName', 'lastName', 'id'],
          model: UserModel,
          first: 2,
          offset: -1,
          order: [['firstName', 'ASC']],
        }),
      { message: `'offset' must be a non-negative safe integer` },
    );
  });

  it('nodes/hasNextPage/hasPreviousPage: are lazily evaluated — do not query the DB until called', async () => {
    let findAllCallCount = 0;
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      model: UserModel,
      first: 2,
      order: [['firstName', 'ASC']],
      findAll: async (query) => {
        findAllCallCount++;

        return UserModel.findAll(query);
      },
    });

    assert.strictEqual(findAllCallCount, 0);

    await page.getNodes();
    assert.strictEqual(findAllCallCount, 1);
  });

  it('nodes/hasNextPage/hasPreviousPage: share a single DB query when called in parallel', async () => {
    let findAllCallCount = 0;
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      model: UserModel,
      first: 2,
      order: [['firstName', 'ASC']],
      findAll: async (query) => {
        findAllCallCount++;

        return UserModel.findAll(query);
      },
    });

    await Promise.all([
      page.getNodes(),
      page.hasNextPage(),
      page.hasPreviousPage(),
    ]);
    assert.strictEqual(findAllCallCount, 1);
  });

  it('nodes/hasNextPage/hasPreviousPage: using last — getNodes and hasPreviousPage share one query; hasNextPage resolves without a query', async () => {
    // With `last`, isLast=true:
    //   getNodes()        → #getPageDeduped (shared)
    //   hasPreviousPage() → #getPageDeduped (shared)
    //   hasNextPage()     → isLast=true, offset=0, no `before` cursor → returns false immediately
    let findAllCallCount = 0;
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      model: UserModel,
      last: 2,
      order: [['firstName', 'ASC']],
      findAll: async (query) => {
        findAllCallCount++;

        return UserModel.findAll(query);
      },
    });

    await Promise.all([
      page.getNodes(),
      page.hasNextPage(),
      page.hasPreviousPage(),
    ]);
    assert.strictEqual(findAllCallCount, 1);
  });

  it('nodes/hasNextPage/hasPreviousPage: using first+after — getNodes and hasNextPage share one query; hasPreviousPage makes a separate backwards query', async () => {
    // With `first` + `after`, isLast=false:
    //   getNodes()        → #getPageDeduped (shared)
    //   hasNextPage()     → #getPageDeduped (shared)
    //   hasPreviousPage() → after is set → separate getPage call with reversed cursor
    let findAllCallCount = 0;
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      model: UserModel,
      first: 2,
      after: { id: 3, firstName: 'Cedric', lastName: 'Anderson' },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
      findAll: async (query) => {
        findAllCallCount++;

        return UserModel.findAll(query);
      },
    });

    await Promise.all([
      page.getNodes(),
      page.hasNextPage(),
      page.hasPreviousPage(),
    ]);
    assert.strictEqual(findAllCallCount, 2);
  });

  it('nodes/hasNextPage/hasPreviousPage: using last+before — getNodes and hasPreviousPage share one query; hasNextPage makes a separate forwards query', async () => {
    // With `last` + `before`, isLast=true:
    //   getNodes()        → #getPageDeduped (shared)
    //   hasPreviousPage() → #getPageDeduped (shared)
    //   hasNextPage()     → before is set → separate getPage call with reversed cursor
    let findAllCallCount = 0;
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      model: UserModel,
      last: 2,
      before: { id: 1, firstName: 'Dimitri', lastName: 'LastName' },
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
      findAll: async (query) => {
        findAllCallCount++;

        return UserModel.findAll(query);
      },
    });

    await Promise.all([
      page.getNodes(),
      page.hasNextPage(),
      page.hasPreviousPage(),
    ]);
    assert.strictEqual(findAllCallCount, 2);
  });

  it('nodes/hasNextPage/hasPreviousPage: sequential calls each trigger their own query (deduplication does not persist across calls)', async () => {
    // Deduplication only coalesces calls made before the first query settles.
    // Once the promise resolves, subsequent calls start a fresh query.
    let findAllCallCount = 0;
    const page = new SequelizePage({
      orderUniqueness: 'append-primary-key',
      model: UserModel,
      first: 2,
      order: [['firstName', 'ASC']],
      findAll: async (query) => {
        findAllCallCount++;

        return UserModel.findAll(query);
      },
    });

    await page.getNodes(); // query 1
    await page.hasNextPage(); // query 2 (dedup promise already settled and cleared)
    assert.strictEqual(findAllCallCount, 2);
  });

  describe('getTotalCount', () => {
    // Ordered set (by firstName ASC, lastName ASC, id ASC):
    // Alan(5), Bernard(4), Cedric Anderson(3), Cedric Brown(2), Dimitri LastName(1), Dimitri LastName(6)
    // Total = 6

    it('returns the total count of all records when no filter is applied', async () => {
      const page = new SequelizePage({
        orderUniqueness: 'append-primary-key',
        model: UserModel,
        first: 2, // only fetches 2 nodes, but total should still be 6
        order: [['firstName', 'ASC']],
      });

      assert.strictEqual(await page.getTotalCount(), 6);
    });

    it('respects the where filter but ignores cursor constraints', async () => {
      // birthDate >= 1990-01-01 matches: Alan(2000), Dimitri(1990), Dimitri(2010) → 3 records
      const page = new SequelizePage({
        orderUniqueness: 'append-primary-key',
        model: UserModel,
        first: 1, // only fetches 1 node
        where: { birthDate: { [Op.gte]: '1990-01-01' } },
        order: [['firstName', 'ASC']],
      });

      assert.strictEqual(await page.getTotalCount(), 3);
    });

    it('ignores after cursor (counts entire matching set, not the cursor-filtered subset)', async () => {
      // after: Cedric Anderson(3) normally filters to 3 records, but totalCount should still be 6
      const page = new SequelizePage({
        orderUniqueness: 'append-primary-key',
        model: UserModel,
        first: 10,
        after: { id: 3, firstName: 'Cedric', lastName: 'Anderson' },
        order: [
          ['firstName', 'ASC'],
          ['lastName', 'ASC'],
        ],
      });

      assert.strictEqual((await page.getNodes()).length, 3); // only 3 after the cursor
      assert.strictEqual(await page.getTotalCount(), 6); // but total is still 6
    });

    it('ignores before cursor (counts entire matching set, not the cursor-filtered subset)', async () => {
      // before: Cedric Anderson(3) normally filters to 2 records, but totalCount should still be 6
      const page = new SequelizePage({
        orderUniqueness: 'append-primary-key',
        model: UserModel,
        first: 10,
        before: { id: 3, firstName: 'Cedric', lastName: 'Anderson' },
        order: [
          ['firstName', 'ASC'],
          ['lastName', 'ASC'],
        ],
      });

      assert.strictEqual((await page.getNodes()).length, 2); // only 2 before the cursor
      assert.strictEqual(await page.getTotalCount(), 6); // but total is still 6
    });

    it('is lazily evaluated — does not query the DB until called', async (t) => {
      const countSpy = t.mock.method(UserModel, 'count');

      new SequelizePage({
        orderUniqueness: 'append-primary-key',
        model: UserModel,
        first: 2,
        order: [['firstName', 'ASC']],
      });

      assert.strictEqual(countSpy.mock.calls.length, 0);
    });

    it('can customize the count query', async () => {
      let countCallCount = 0;
      const where = { firstName: 'Alan' };
      const page = new SequelizePage({
        orderUniqueness: 'append-primary-key',
        model: UserModel,
        first: 2,
        attributes: ['firstName'],
        where,
        order: [['firstName', 'ASC']],
        count: async (query) => {
          countCallCount++;
          assert.strictEqual(query.where, where);

          // attributes must not be passed to count, only to findAll
          assert.strictEqual('attributes' in query, false);

          return 42;
        },
      });

      assert.strictEqual(countCallCount, 0);
      assert.strictEqual(await page.getTotalCount(), 42);
      assert.strictEqual(countCallCount, 1);
    });
  });
});

after(async () => {
  await sequelize.close();
});
