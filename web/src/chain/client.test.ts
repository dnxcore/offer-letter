import { Account, Keypair, Operation, type Transaction } from '@stellar/stellar-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { send, server } from './client.ts';
import { keySigner } from './signer.ts';

const pair = Keypair.random();
const signer = keySigner(pair.secret());
const operation = Operation.bumpSequence({ bumpTo: '1' });

/** A network that reports these results, one for each transaction sent. */
function network(...results: ('SUCCESS' | 'FAILED')[]) {
  vi.spyOn(server, 'getAccount').mockImplementation(async () => new Account(pair.publicKey(), '1'));
  const prepare = vi
    .spyOn(server, 'prepareTransaction')
    .mockImplementation(async (built) => built as Transaction);
  const sendTransaction = vi
    .spyOn(server, 'sendTransaction')
    .mockResolvedValue({ status: 'PENDING', hash: 'abc' } as never);
  const poll = vi.spyOn(server, 'pollTransaction');
  for (const status of results) poll.mockResolvedValueOnce({ status } as never);
  return { prepare, sendTransaction };
}

afterEach(() => vi.restoreAllMocks());

describe('sending a transaction', () => {
  it('prepares once more when the first failed on the network', async () => {
    const { prepare, sendTransaction } = network('FAILED', 'SUCCESS');

    await expect(send(signer, operation)).resolves.toMatchObject({ hash: 'abc' });

    expect(prepare).toHaveBeenCalledTimes(2);
    expect(sendTransaction).toHaveBeenCalledTimes(2);
  });

  it('gives up after the second failure', async () => {
    const { sendTransaction } = network('FAILED', 'FAILED');

    await expect(send(signer, operation)).rejects.toThrow('nothing moved');

    expect(sendTransaction).toHaveBeenCalledTimes(2);
  });

  it('sends nothing more when the second preparation is refused', async () => {
    const { prepare, sendTransaction } = network('FAILED');
    prepare
      .mockImplementationOnce(async (built) => built as Transaction)
      .mockRejectedValueOnce(new Error('HostError: Error(Contract, #9)'));

    await expect(send(signer, operation)).rejects.toThrow('The time for this has passed.');

    expect(sendTransaction).toHaveBeenCalledTimes(1);
  });
});
