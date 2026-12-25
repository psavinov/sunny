{ Runs the original Delphi routines on data from a file.
  The two include files hold LoadAntData and Calculation exactly as they are in the Delphi sources. }
{$mode delphi}{$R-}{$Q-}
program oracle;
uses sysutils, math, inifiles;

type
  TGrid = class
    RowCount: integer;
    Data: array[0..200, 0..200] of string;
    function GetCell(c, r: integer): string;
    procedure SetCell(c, r: integer; const v: string);
    property Cells[c, r: integer]: string read GetCell write SetCell;
  end;
  TComplexFrame = class StringGrid1: TGrid; end;
  TMainFrame = class ComplexFrame1: TComplexFrame; end;
  TApp = class ExeName: string; end;

{TYPES}

var
  mainframe: TMainFrame;
  application: TApp;
  sets: TSets;
  ANTS: TKT;
  epo, epp: array[1..5] of real;

function TGrid.GetCell(c, r: integer): string; begin Result := Data[c, r]; end;
procedure TGrid.SetCell(c, r: integer; const v: string); begin Data[c, r] := v; end;

function fixpoint(ins:string):string;
var s:string;
begin
s:=ins;
if pos('.',s)<>0 then s[pos('.',s)]:=',';
fixpoint:=s;
end;

{$I load.inc}
{$I calculation.inc}

var
  f: textfile; key, line: string; c, r, i: integer; x, y, z: real; dot: TFormatSettings;
begin
  DefaultFormatSettings.DecimalSeparator := ',';
  dot := DefaultFormatSettings; dot.DecimalSeparator := '.';
  mainframe := TMainFrame.Create;
  mainframe.ComplexFrame1 := TComplexFrame.Create;
  mainframe.ComplexFrame1.StringGrid1 := TGrid.Create;
  application := TApp.Create;
  application.ExeName := '/work/app.exe';
  assign(f, '/work/input.txt'); reset(f);
  while not eof(f) do begin
    readln(f, key);
    if key = 'sets' then readln(f, sets.DHA, sets.CHU, sets.DVA, sets.CVU)
    else if key = 'rows' then begin readln(f, i); mainframe.ComplexFrame1.StringGrid1.RowCount := i + 2; end
    else if key = 'cell' then begin
      readln(f, c, r); readln(f, line);
      mainframe.ComplexFrame1.StringGrid1.Cells[c, r] := line;
    end
    else if key = 'load' then LoadAntData(ANTS)
    else if key = 'point' then begin
      readln(f, line); x := strtofloat(line, dot);
      readln(f, line); y := strtofloat(line, dot);
      readln(f, line); z := strtofloat(line, dot);
      Calculation(z, x, y);
      for i := 1 to 5 do write(floattostrf(epo[i], ffExponent, 15, 3, dot), ' ');
      for i := 1 to 5 do write(floattostrf(epp[i], ffExponent, 15, 3, dot), ' ');
      writeln;
    end;
  end;
end.
