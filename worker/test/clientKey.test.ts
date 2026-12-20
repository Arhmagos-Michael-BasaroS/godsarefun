import { describe, expect, it } from 'vitest';
import { clientKey } from '../src/clientKey';

describe('clientKey: one key per client network', () => {
  it('keeps an IPv4 address as it is', () => {
    expect(clientKey('203.0.113.7')).toBe('203.0.113.7');
  });

  it('keys an IPv6 address by its /64, however the rest is written', () => {
    const key = '2001:db8:1:2::/64';
    expect(clientKey('2001:db8:1:2:3:4:5:6')).toBe(key);
    expect(clientKey('2001:db8:1:2::9')).toBe(key);
    expect(clientKey('2001:DB8:0001:0002:ffff:0:0:1')).toBe(key);
    expect(clientKey('2001:db8:1:2::')).toBe(key);
    expect(clientKey('2001:db8:1:3::9')).not.toBe(key);
  });

  it('expands "::" in the network half too', () => {
    expect(clientKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(clientKey('::1')).toBe('0:0:0:0::/64');
  });

  it('drops a zone id', () => {
    expect(clientKey('FE80::1%eth0')).toBe('fe80:0:0:0::/64');
  });

  it('keys an IPv4 client seen through IPv6 as its IPv4 address', () => {
    expect(clientKey('::ffff:198.51.100.4')).toBe('198.51.100.4');
    expect(clientKey('::ffff:c633:6404')).toBe('198.51.100.4');
  });

  it('never throws on a strange header, and keeps its text', () => {
    expect(clientKey(null)).toBe('unknown');
    expect(clientKey(undefined)).toBe('unknown');
    expect(clientKey('  ')).toBe('unknown');
    expect(clientKey('abc:::')).toBe('abc:::');
    expect(clientKey('1:2:3:4:5:6:7:8:9')).toBe('1:2:3:4:5:6:7:8:9');
    expect(clientKey('1.2.3.4::')).toBe('1.2.3.4::');
    expect(clientKey('::ffff:300.1.1.1')).toBe('::ffff:300.1.1.1');
  });
});
