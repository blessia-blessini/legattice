// LEGAL NOTE:
// LEGATTICE (tm) - FOSS scans and the ledger of what they leave open
// Copyright (C) 2026 Owner of blessini.com (a.k.a Blessia)
// email: blessia AT blessini.com
// Dual-licensed: AGPL-3.0-or-later (notice below) or a commercial licence,
// see README.md, section LICENSING.
// LEGATTICE is a trademark of the owner of blessini.com. Neither licence grants
// any right to the name; see README.md, section TRADEMARKS.
//
// GNU AFFERO GENERAL PUBLIC LICENSE V3 NOTICE:
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.
//
// See LICENSE file in GitHub root folder of the repository.
// END OF NOTE

//**************************************************************
// A minimal ZIP writer for the release files (docs/notices.md, 6.1):
// flat files only, deflated, with a fixed date, so the same files
// give the same bytes (LGT-REQ-09). Node built-ins only (zlib's
// deflateRawSync and crc32); no reader -- any unzip tool reads it.
// Format: PKWARE APPNOTE 6.3, local headers, central directory and
// end record; no ZIP64, so each file and the whole stay below 4 GiB.
//**************************************************************

import zlib from 'node:zlib';

/** The DOS date of every entry: 1980-01-01 (the format's earliest), time 00:00. */
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
const DOS_TIME = 0;
/** General purpose flag bit 11: the names are UTF-8. */
const FLAG_UTF8 = 0x0800;
const METHOD_DEFLATE = 8;
/** Version needed to extract: 2.0 (deflate). */
const VERSION_NEEDED = 20;
/** The most one entry, or the archive, may hold without ZIP64. */
const MAX_SIZE = 0xffffffff;
const MAX_ENTRIES = 0xffff;


//**************************************************************
// checkZipName
//**************************************************************
/**
 * A name a release file may have inside the zip: one file, no folder,
 * nothing a careless unzip could write outside its target folder.
 */
export function checkZipName(name) {
    if (typeof name !== 'string' || !name) throw new Error('zip: an entry needs a name');
    if (/[\\/:]/.test(name) || name === '.' || name === '..' || /[\u0000-\u001f]/.test(name)) {
        throw new Error(`zip: "${name}" is not a plain file name (no folders, drive letters or control characters)`);
    }
}
// checkZipName END ********************************************


//**************************************************************
// zipFiles
//**************************************************************
/**
 * The bytes of a zip holding `entries` ([name, Buffer | string]) in the
 * order given. Names must be plain file names and unique.
 */
export function zipFiles(entries) {
    if (!Array.isArray(entries) || entries.length === 0) throw new Error('zip: nothing to put in it');
    if (entries.length > MAX_ENTRIES) throw new Error(`zip: more than ${MAX_ENTRIES} entries`);
    const seen = new Set();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const [name, content] of entries) {
        checkZipName(name);
        if (seen.has(name)) throw new Error(`zip: "${name}" twice`);
        seen.add(name);
        const data = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
        const packed = zlib.deflateRawSync(data, { level: 9 });
        const nameBytes = Buffer.from(name, 'utf8');
        if (data.length > MAX_SIZE || packed.length > MAX_SIZE) throw new Error(`zip: "${name}" is too large`);
        const crc = zlib.crc32(data);

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(VERSION_NEEDED, 4);
        local.writeUInt16LE(FLAG_UTF8, 6);
        local.writeUInt16LE(METHOD_DEFLATE, 8);
        local.writeUInt16LE(DOS_TIME, 10);
        local.writeUInt16LE(DOS_DATE, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(packed.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(nameBytes.length, 26);
        local.writeUInt16LE(0, 28);

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(VERSION_NEEDED, 4);   // made by: MS-DOS, 2.0
        central.writeUInt16LE(VERSION_NEEDED, 6);
        central.writeUInt16LE(FLAG_UTF8, 8);
        central.writeUInt16LE(METHOD_DEFLATE, 10);
        central.writeUInt16LE(DOS_TIME, 12);
        central.writeUInt16LE(DOS_DATE, 14);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(packed.length, 20);
        central.writeUInt32LE(data.length, 24);
        central.writeUInt16LE(nameBytes.length, 28);
        // extra length, comment length, disk number, internal and external attributes: 0
        central.writeUInt32LE(offset, 42);

        locals.push(local, nameBytes, packed);
        centrals.push(central, nameBytes);
        offset += local.length + nameBytes.length + packed.length;
        if (offset > MAX_SIZE) throw new Error('zip: the archive is too large');
    }
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, directory, end]);
}
// zipFiles END ************************************************
